// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower reads a Claude Code conversation's run of a work plan script back from the command its Bash or
 * PowerShell tool ran, to confirm what the script asked for (chat/src/host/shell-calls.js scriptRuns(), which
 * messages.js, supervise.js, retitle.js and src/agent-host/schedule-calls.js use). With the plugin on Node the model
 * runs <script>.js: through Agent Tower's launcher, through node, or on Windows through the Node the launcher recorded,
 * with ELECTRON_RUN_AS_NODE=1 in front in Bash and set as a statement of its own in PowerShell. Each of those is read,
 * the .py forms of the other agents' supervisors are read as before, and a .js given to Python, which would not run
 * it, is not. The commands the staged skills teach are read as runs of their scripts once their placeholder is filled.
 */
const path = require('path');
const fs = require('fs');

module.exports = async ({ eq, root }) => {
  const S = require(path.join(root, 'chat', 'src', 'host', 'shell-calls.js'));
  const schedule = require(path.join(root, 'src', 'agent-host', 'schedule-calls.js'));
  const retitle = require(path.join(root, 'chat', 'src', 'host', 'retitle.js'));
  const ID = '0b0c6a3e-1111-4222-8333-444455556666';
  const here = (tag) => ` <<'EOF'\n${tag}\nEOF`;
  const runs = (command, name, dialect = 'posix') => S.scriptRuns(command, name, dialect).map((r) => [r.args, r.stdin]);

  const forms = [
    ['the launcher', `/home/ann/.agent-tower/bin/run-node /home/ann/.agent-tower/marketplace/claude/agent-work-plan/hooks/steward-relay.js ${ID}${here('hi')}`],
    ['node', `node /p/hooks/steward-relay.js ${ID}${here('hi')}`],
    ['the recorded Node in Bash', `ELECTRON_RUN_AS_NODE=1 'C:\\Users\\Ann Lee\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe' 'C:\\p\\hooks\\steward-relay.js' ${ID}${here('hi')}`],
    ['the launcher on Windows', `'C:\\Users\\ann\\.agent-tower\\bin\\run-node.cmd' 'C:\\p\\hooks\\steward-relay.js' ${ID}${here('hi')}`],
    ['Python with the .py', `python3 /p/hooks/steward-relay.py ${ID}${here('hi')}`],
  ];
  for (const [what, command] of forms) eq(runs(command, 'steward-relay.py'), [[[ID], 'hi\n']], `a run of steward-relay through ${what} is read`);
  eq(runs(`python3 /p/hooks/steward-relay.js ${ID}${here('hi')}`, 'steward-relay.py'), [], 'a .js given to Python is not a run of the script');
  eq(runs(`/home/ann/.agent-tower/bin/run-node /p/hooks/steward-relay.py ${ID}${here('hi')}`, 'steward-relay.py'), [], 'a .py given to the Node launcher is not one either');

  /* PowerShell: the variable set as a statement of its own, then the program called with &. */
  eq(runs(`$env:ELECTRON_RUN_AS_NODE='1'; & 'C:\\Program Files\\Microsoft VS Code\\Code.exe' 'C:\\p\\hooks\\retitle.js' --asked`, 'retitle.py', 'powershell'), [[['--asked'], null]],
    'a PowerShell call of the recorded Node is read');
  const piped = "$OutputEncoding = [Text.UTF8Encoding]::new($false)\n$env:ELECTRON_RUN_AS_NODE='1'\n@'\n{\"name\": \"Build check\", \"prompt\": \"Check it.\", \"cron\": \"0 9 * * 1-5\"}\n'@ | & 'C:\\Program Files\\Microsoft VS Code\\Code.exe' 'C:\\p\\hooks\\schedule-task.js' create";
  eq(schedule.commandCalls(piped, 'powershell').map((c) => [c.op, c.call && c.call.name]), [['create', 'Build check']], 'a here-string piped into the recorded Node is read as schedule-task\'s request');

  /* The forms the staged skills teach, their placeholder filled in with a launcher's words. */
  const skill = (name) => fs.readFileSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'skills', name, 'SKILL.md'), 'utf8');
  const fill = (text) => text.replace(/<plugin folder>|<this plugin>/g, '/home/ann/.agent-tower/marketplace/claude/agent-work-plan').replace(/^node /gm, '/home/ann/.agent-tower/bin/run-node ');
  const blocks = (text, lang) => [...text.matchAll(new RegExp(`^\`\`\`${lang}\\n([\\s\\S]*?)^\`\`\`$`, 'gm'))].map((m) => m[1]);
  const send = blocks(skill('messages'), 'sh').map(fill).find((b) => b.includes('message.js send'));
  eq(S.messageSends(send.replace('<key>', 'claude:' + ID).replace('<the message>', 'Hello'), 'posix'), [{ to: 'claude:' + ID, text: 'Hello' }], 'the messages skill\'s send is read');
  const sched = blocks(skill('schedules'), 'sh').map(fill)[0];
  eq(schedule.commandCalls(sched, 'posix').map((c) => [c.op, (c.call && c.call.command) || '']),
    [['create', ''], ['create', './scripts/check.sh --since 1d'], ['list', ''], ['update', ''], ['delete', '']], 'the schedules skill\'s commands are read, the one that asks for a command task with its command');
  const rename = blocks(skill('retitle'), 'bash').map(fill)[0];
  eq(retitle.commandCalls(rename, 'posix').map((c) => c.title), ['New title'], 'the retitle skill\'s command is read');
  const relay = fill(skill('supervisor')).split('\n').find((l) => /steward-relay\.js <session id> <<'EOF'/.test(l)).trim();
  eq(S.relayRequests(`${relay.replace('<session id>', ID)}\nPlease rebase.\nEOF`, 'posix').map((r) => [r.kind, r.text]), [['relay', 'Please rebase.']], 'the supervisor skill\'s relay command is read');
};
