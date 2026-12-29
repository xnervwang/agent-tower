// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A model's command run by the host's side of the scheduled commands (src/agent-host/schedule-commands.js) with the
 * real keeper (command-run.js) on this system: it goes through no shell, its program the one its approval pinned, its
 * arguments as given; a script changed since its approval runs nothing (script-changed); one that changes itself while
 * it runs gives its result with the change (command.scriptChanged). On Linux and macOS a #! script, on Windows a .cmd.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const C = require(path.join(__dirname, '..', '..', 'src', 'agent-host', 'schedule-commands.js'));
  const M = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'model-command.js'));
  const { createStore } = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'store.js'));
  const win = process.platform === 'win32';
  const base = tmp('model-run');
  const dir = fs.realpathSync(tmp('model-run-work'));
  const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 } });
  store.ready();
  const cmds = C.createCommands({ store, d: { base, run: path.join(base, 'run') }, loginEnv: async () => ({ ok: true, env: process.env }), registryEnv: async () => ({ ok: true, env: process.env }),
    codePages: async () => ({ oem: 437, acp: 1252 }), trustOf: () => ({ state: 'trusted', of: dir, realPath: dir }), pollMs: 50, checkMs: 200 });
  const name = win ? 'check.cmd' : 'check.sh';
  const script = path.join(dir, name);
  const write = (text) => fs.writeFileSync(script, text);
  write(win ? '@echo off\r\necho [%~1] [%~2]\r\n' : '#!/bin/sh\nprintf "[%s] " "$@"\necho\n');
  const line = `${win ? '.\\' : './'}${name} one "two words"`;
  let n = 0;
  const id = 'a1b2c3d4e5f6';
  async function runOnce(approvedWith) {
    const command = { line, cwd: dir, timeoutMinutes: 1, origin: 'model' };
    const p = approvedWith || await cmds.proposalOf(command);
    const task = { id, kind: 'command', name: 'Check', revision: 1, number: 1, command: Object.assign({}, command, { program: p.program }), approval: { state: 'approved', revision: 1, fingerprint: p.fingerprint },
      trust: { trusted: true, realPath: dir, at: 1 }, target: { kind: 'none' }, schedule: { type: 'every', minutes: 60 }, tz: 'UTC' };
    store.putTask(task);
    /* The run's record comes first in the core, which makes the folder its log goes in. */
    fs.mkdirSync(store.paths.runsOf(id), { recursive: true, mode: 0o700 });
    n++;
    const owner = { pid: process.pid, procStart: null, machine: 'm', runId: `${id}-${n}`, at: Date.now(), heartbeatAt: Date.now() };
    store.claim(id, owner);
    try { return await cmds.run(task, { runId: `${id}-${n}`, slot: n, n: 1, owner, catchUp: false }); } finally { store.release(id); }
  }
  const approved = await cmds.proposalOf({ line, cwd: dir, timeoutMinutes: 1, origin: 'model' });
  eq([approved.refused || '', approved.program.script], ['', fs.realpathSync(script)], 'the host finds the program and files of the command');
  const r = await runOnce(approved);
  eq([r.outcome, r.command.exitCode, String(r.command.tail).trim(), r.command.scriptChanged || ''], ['done', 0, '[one] [two words]', ''],
    'it runs through no shell: its arguments reach the script as given, quotes taken out, the words in quotes one');
  /* The files are not read again before or after a run while their identity is the one the approval took: a hash the
     approval gives for the script as it is stands, which a read of it would not give. */
  const real = fs.realpathSync(script);
  const named = Object.assign({}, approved, { fingerprint: approved.fingerprint.map((f) => (f.real === real ? Object.assign({}, f, { sha256: 'f'.repeat(64) }) : f)) });
  const rk = await runOnce(named);
  eq([rk.outcome, (rk.command && rk.command.scriptChanged) || ''], ['done', ''],
    'while the script\'s identity is the one approved, neither the check before the run nor the one after reads it again');
  write(win ? '@echo off\r\necho changed\r\n' : '#!/bin/sh\necho changed\n');
  const r2 = await runOnce(approved);
  eq([r2.outcome, String(r2.reason).split(':')[0], String(r2.reason).includes(fs.realpathSync(script))], ['skipped', 'script-changed', true], 'changed since its approval, it runs nothing, and says which file');
  write(win ? '@echo off\r\necho rem more>> "%~f0"\r\n' : '#!/bin/sh\necho "# more" >> "$0"\n');
  const now = await cmds.proposalOf({ line, cwd: dir, timeoutMinutes: 1, origin: 'model' });
  const r3 = await runOnce(now);
  eq([r3.outcome, String(r3.command.scriptChanged || '').includes(fs.realpathSync(script))], ['done', true], 'one that changes itself while it runs gives its result and the change');
  void M;
};
