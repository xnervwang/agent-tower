// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row command Claude Code's work plan hooks give the model on Windows (shared/plugin/claude/plan_agent.js
 * windows_row(), which plan_common.js row_command() takes): it starts the Node that Agent Tower's launcher recorded for
 * the machine, bin/nodes/win32-<COMPUTERNAME>, rather than the launcher, a batch file whose arguments cmd.exe would
 * read. The line is for Bash, with ELECTRON_RUN_AS_NODE=1 in front for VS Code's own program; the injected help gives
 * the PowerShell line as well, which sets the variable first and calls the program with &. Without a record the
 * launcher's line stays. The scripts run here in a process that takes itself for Windows; the Bash line is then run by
 * a shell with text cmd.exe would change, and the program gets it as written.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const hooks = path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks');
  const home = tmp('row-win-home');
  const bin = path.join(home, '.agent-tower', 'bin');
  fs.mkdirSync(path.join(bin, 'nodes'), { recursive: true });
  /* The program the record names: a script that prints what it was given and whether it runs as Node. */
  const program = path.join(tmp('row-win-prog'), 'Code Test.exe');
  fs.writeFileSync(program, '#!/bin/sh\nprintf "ELECTRON_RUN_AS_NODE=%s\\n" "${ELECTRON_RUN_AS_NODE:-}"\nfor a in "$@"; do printf "[%s]\\n" "$a"; done\n', { mode: 0o755 });
  const plan = path.join(home, '.claude', 'plugins', 'data', 'agent-work-plan-agent-tower', '00000000-0000-4000-8000-0000000000a1.json');
  /* What the hooks' modules give in a process that takes itself for Windows on machine RowBox. */
  const ask = () => {
    const r = cp.spawnSync(process.execPath, ['-e', `Object.defineProperty(process, 'platform', { value: 'win32' });
const A = require(${JSON.stringify(path.join(hooks, 'plan_agent.js'))});
const C = require(${JSON.stringify(path.join(hooks, 'plan_common.js'))});
process.stdout.write(JSON.stringify({ row: C.row_command(process.argv[1]), help: A.row_help(process.argv[1], C.row_command(process.argv[1]), C.launcher_quoted()), tool: C.ROW_TOOL, launcher: C.launcher()[0] }));`, plan],
    { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, COMPUTERNAME: 'RowBox', AGENT_TOWER_NODE: '' } });
    try { return JSON.parse(r.stdout); } catch (_) { return { failed: `${r.stdout}${r.stderr}`.slice(-600) }; }
  };
  const record = (kind) => fs.writeFileSync(path.join(bin, 'nodes', 'win32-rowbox'), `${program}\n${kind}\n`);

  const none = ask();
  eq([none.failed, none.row && none.row.includes('run-node.cmd'), none.row && none.row.includes('ELECTRON_RUN_AS_NODE')], [undefined, true, false],
    'with no record for the machine, the row command is the launcher\'s');

  record('electron');
  const vs = ask();
  /* A word as shlex.quote() writes it: bare when it holds only safe characters. */
  const q = (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, "'\"'\"'")}'`);
  eq(vs.row, `ELECTRON_RUN_AS_NODE=1 ${q(program)} ${q(vs.tool)} ${q(plan)}`, 'with VS Code\'s program on record, the Bash line starts it as Node directly');
  const help = (vs.help || []).join(' ');
  eq([help.includes(`To change a row: ${vs.row} set <row>`), help.includes(`$env:ELECTRON_RUN_AS_NODE='1'; & '${program}' '${vs.tool}' '${plan}'`), help.includes('run-node.cmd')],
    [true, true, false], 'the help gives the Bash line, and the PowerShell line that sets the variable first and calls the program with &');

  /* The skill search command (tell-skill-search.js) on Windows starts the recorded Node the same way. */
  const search = cp.spawnSync(process.execPath, ['-e', `Object.defineProperty(process, 'platform', { value: 'win32' });
const T = require(${JSON.stringify(path.join(hooks, 'tell-skill-search.js'))});
process.stdout.write(JSON.stringify({ got: T.command_for('00000000-0000-4000-8000-0000000000a1'), tool: T.SEARCH_TOOL }));`],
  { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, COMPUTERNAME: 'RowBox', AGENT_TOWER_NODE: '' } });
  let found = null;
  try { found = JSON.parse(search.stdout); } catch (_) { found = { failed: `${search.stdout}${search.stderr}`.slice(-600) }; }
  eq([found.failed, found.got && found.got[0], found.got && found.got[1]],
    [undefined, `ELECTRON_RUN_AS_NODE=1 ${q(program)} ${q(found.tool || '')} 00000000-0000-4000-8000-0000000000a1`, false],
    'the skill search command starts VS Code\'s program on record as Node too, not the launcher');

  record('node');
  const plain = ask();
  eq([plain.row, (plain.help || []).join(' ').includes(`instead, followed by the same set or add`) && (plain.help || []).join(' ').includes(`& '${program}' '${plain.tool}'`)],
    [`${q(program)} ${q(plain.tool)} ${q(plan)}`, true], 'with a plain Node on record, neither line sets the variable');

  /* The Bash line as a shell runs it, with the text the model adds: what cmd.exe would read (%NAME%, &, |, ^, ") reaches
     the program as written. */
  if (process.platform === 'win32') { note('the Bash line is run under /bin/sh only on Linux and macOS'); return; }
  record('electron');
  const got = ask();
  const r = cp.spawnSync('/bin/sh', ['-c', `${got.row} add doing 'Fix A & B | %PATH% ^ "q"'`], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } });
  eq(r.stdout.split('\n').filter(Boolean), ['ELECTRON_RUN_AS_NODE=1', `[${got.tool}]`, `[${plan}]`, '[add]', '[doing]', '[Fix A & B | %PATH% ^ "q"]'],
    'the program gets the row tool, the plan and the model\'s text as written, run as Node');
};
