// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/agent-host/schedule-calls.js on Windows: a Claude Code conversation runs schedule-task.py from its PowerShell tool
 * as well as its Bash tool, and its command is read the way that tool's shell reads it (chat/src/host/shell-calls.js
 * shellDialect()). In PowerShell the parameters are the JSON a here-string or a string piped straight into the script
 * holds. The forms a POSIX shell runs give the results they gave before PowerShell was known, which are pinned below.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const calls = require(path.join(root, 'src', 'agent-host', 'schedule-calls.js'));
  const HOOKS = 'C:\\Users\\dev\\.claude\\plugins\\marketplaces\\agent-tower\\agent-work-plan\\hooks';
  const ST = `${HOOKS}\\schedule-task.py`;
  const Q = 'python3 ~/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/schedule-task.py';
  const params = { name: 'Look again', prompt: 'Check the build.', every_minutes: 30 };
  const J = JSON.stringify(params);
  const PS = 'powershell';
  const CLAUDE = '00000000-0000-4000-8000-0000000000e1';

  /* ── Reading a PowerShell command back ── */
  eq(calls.commandCalls(`@'\n${J}\n'@ | py -3 ${ST} create`, PS), [{ op: 'create', call: params }], 'PowerShell: the JSON of a here-string piped into the script');
  eq(calls.commandCalls(`@'\r\n${J}\r\n'@ | py ${ST} create`, PS), [{ op: 'create', call: params }], 'lines that end in CRLF');
  eq(calls.commandCalls(`'${J}' | python.exe ${ST} create`, PS), [{ op: 'create', call: params }], 'a single-quoted string');
  eq(calls.commandCalls(`"{""id"": ""abcdef012345""}" | py ${ST} delete`, PS), [{ op: 'delete', call: { id: 'abcdef012345' } }], 'a double-quoted one with doubled quotes');
  eq(calls.commandCalls(`'${J}' | py C:/Users/dev/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/schedule-task.py update`, PS),
    [{ op: 'update', call: params }], 'forward slashes too');
  eq(calls.commandCalls(`py ${ST} list`, PS), [{ op: 'list', call: {} }], 'a list needs nothing piped in');
  eq(calls.commandCalls(`& "C:\\Program Files\\Python312\\python.exe" "${ST}" list`, PS), [{ op: 'list', call: {} }], 'the call operator and a quoted interpreter path');
  eq(calls.commandCalls(`@"\n{"name": "$HOME"}\n"@ | py ${ST} create`, PS), [], 'a here-string PowerShell would expand stands for nothing');
  eq(calls.commandCalls(`Get-Content -Raw task.json | py ${ST} create`, PS), [], 'nor input from a command');
  eq(calls.commandCalls(`@'\n[1, 2]\n'@ | py ${ST} create`, PS), [], 'nor input that is not an object');
  eq(calls.commandCalls(`@'\n{}\n'@ | py ${ST} archive`, PS), [], 'nor an op the script does not have');
  eq(calls.commandCalls(`${Q} create <<'EOF'\n${J}\nEOF`, PS), [], 'PowerShell has no here-document');

  /* ── The same forms in a POSIX shell, as before ── */
  const forms = [
    [`${Q} create <<'EOF'\n${J}\nEOF`, [{ op: 'create', call: params }]],
    [`${Q} list`, [{ op: 'list', call: {} }]],
    [`@'\n${J}\n'@ | py -3 ${ST} create`, []],
    [`'${J}' | py ${ST} create`, []],
    [`py ${ST} list`, []],
    [`& "C:\\Program Files\\Python312\\python.exe" "${ST}" list`, [{ op: 'list', call: {} }]],
    [`python3 'C:\\Users\\dev\\hooks\\schedule-task.py' create <<'EOF'\n${J}\nEOF`, [{ op: 'create', call: params }]],
    [`py ${ST} delete <<'EOF'\n{"id":"abcdef012345"}\nEOF`, []],
  ];
  for (const [cmd, want] of forms) {
    eq(calls.commandCalls(cmd), want, `POSIX, as before: ${JSON.stringify(cmd).slice(0, 60)}`);
    eq(calls.commandCalls(cmd, 'posix'), want, `POSIX named: ${JSON.stringify(cmd).slice(0, 60)}`);
  }

  /* ── Confirming a call from the PowerShell tool ── */
  {
    const t = 1000000;
    const c = calls.createScheduleCalls({ now: () => t, confirmMs: 0 });
    let feed = null;
    c.track(CLAUDE, 'claude', { on(fn) { feed = fn; return () => { feed = null; }; } });
    feed({ type: 'toolCall', id: 'b1', name: 'Bash', input: { command: `@'\n${J}\n'@ | py -3 ${ST} create` } });
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', params, { at: t, via: 'command' }), false, 'bash reads no here-string, so a Bash call with one confirms nothing');
    feed({ type: 'toolCall', id: 'p1', name: 'PowerShell', input: { command: `@'\n${J}\n'@ | py -3 ${ST} create` } });
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', params, { at: t, via: 'command' }), true, 'a Claude Code conversation\'s schedule-task.py command from its PowerShell tool confirms its request');
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', params, { at: t, via: 'command' }), false, 'once only');
    feed({ type: 'toolCall', id: 'p2', name: 'PowerShell', input: { command: `py ${ST} list` } });
    eq(await c.madeRequest(CLAUDE, 'claude', 'list', {}, { at: t, via: 'command' }), true, 'a list from the PowerShell tool');
    feed({ type: 'toolCall', id: 'r1', name: 'Read', input: { command: `py ${ST} list` } });
    eq(await c.madeRequest(CLAUDE, 'claude', 'list', {}, { at: t, via: 'command' }), false, 'a tool that runs no command confirms nothing');
    c.dispose();
  }

  /* ── The PowerShell form the Claude Code plugin's schedules skill teaches, its placeholders filled in ── */
  const skill = fs.readFileSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'skills', 'schedules', 'SKILL.md'), 'utf8');
  const PLUGIN = 'C:\\Users\\dev\\.claude\\plugins\\cache\\agent-tower\\agent-work-plan\\1.0.0';
  const blocks = [...skill.matchAll(/^```powershell\n([\s\S]*?)^```$/gm)].map((m) => m[1].replace(/<plugin folder>/g, PLUGIN).replace(/<task id>/g, 'abcdef012345'));
  eq(blocks.length, 1, 'the schedules skill teaches one PowerShell block');
  eq(calls.commandCalls(blocks[0] || '', PS), [
    { op: 'create', call: { name: 'Build check', prompt: 'Check whether the nightly build passed and report the failures.', cron: '0 9 * * 1-5' } },
    { op: 'list', call: {} },
    { op: 'update', call: { id: 'abcdef012345', revision: 1, every_minutes: 60 } },
    { op: 'delete', call: { id: 'abcdef012345' } },
  ], 'each of its four commands reads back with the parameters the skill gives');
};
