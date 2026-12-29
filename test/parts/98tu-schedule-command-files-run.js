// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A user's command run by the host's side of the scheduled commands (src/agent-host/schedule-commands.js) with the real
 * keeper (command-run.js) on this system: the record's fingerprint of the files it names gives each file's identity,
 * and at the next run a file whose identity is the one the run before gave keeps that run's hash, not read again, so
 * that the record does not say the files changed; a file whose content changed is read again and the record says so.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const C = require(path.join(__dirname, '..', '..', 'src', 'agent-host', 'schedule-commands.js'));
  const { createStore } = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'store.js'));
  const win = process.platform === 'win32';
  const base = tmp('user-files-run');
  const dir = fs.realpathSync(tmp('user-files-run-work'));
  const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 } });
  store.ready();
  const cmds = C.createCommands({ store, d: { base, run: path.join(base, 'run') }, loginEnv: async () => ({ ok: true, env: process.env }), registryEnv: async () => ({ ok: true, env: process.env }),
    codePages: async () => ({ oem: 437, acp: 1252 }), trustOf: () => ({ state: 'trusted', of: dir, realPath: dir }), pollMs: 50, checkMs: 200 });
  const data = path.join(dir, 'data.txt');
  fs.writeFileSync(data, 'first\n');
  const line = `${win ? 'type' : 'cat'} data.txt`;
  const id = 'b1c2d3e4f5a6';
  let n = 0;
  async function runOnce(previousFingerprint) {
    const task = { id, kind: 'command', name: 'Data', revision: 1, number: 1, command: { line, cwd: dir, timeoutMinutes: 1, origin: 'user' }, approval: { state: 'approved', revision: 1 },
      trust: { trusted: true, realPath: dir, at: 1 }, target: { kind: 'none' }, schedule: { type: 'every', minutes: 60 }, tz: 'UTC' };
    store.putTask(task);
    fs.mkdirSync(store.paths.runsOf(id), { recursive: true, mode: 0o700 });
    n++;
    const owner = { pid: process.pid, procStart: null, machine: 'm', runId: `${id}-${n}`, at: Date.now(), heartbeatAt: Date.now() };
    store.claim(id, owner);
    try { return await cmds.run(task, { runId: `${id}-${n}`, slot: n, n: 1, owner, catchUp: false, previousFingerprint }); } finally { store.release(id); }
  }
  const r1 = await runOnce(null);
  const files = (r1.command && r1.command.fingerprint && r1.command.fingerprint.files) || [];
  const mine = files.find((f) => f.real === data) || {};
  eq([r1.outcome, String(r1.command.tail).trim(), typeof mine.stamp, /^[0-9a-f]{64}$/.test(String(mine.sha256))], ['done', 'first', 'string', true],
    'the run\'s record has the fingerprint of the file the command names, with its identity');
  /* The run before's hash, made up, with the file's identity as it is: the next run keeps it, not reading the file. */
  const told = files.map((f) => (f.real === data ? Object.assign({}, f, { sha256: 'f'.repeat(64) }) : f));
  const r2 = await runOnce(told);
  const kept = ((r2.command.fingerprint || {}).files || []).find((f) => f.real === data) || {};
  eq([r2.outcome, kept.sha256, r2.command.fingerprint && r2.command.fingerprint.changed], ['done', 'f'.repeat(64), false],
    'at the next run a file whose identity is the one the run before gave keeps that hash, not read again, and no change is told');
  fs.writeFileSync(data, 'second\n');
  const r3 = await runOnce(files);
  eq([r3.outcome, String(r3.command.tail).trim(), r3.command.fingerprint && r3.command.fingerprint.changed], ['done', 'second', true], 'a file whose content changed is read again, and the record says the files changed');
};
