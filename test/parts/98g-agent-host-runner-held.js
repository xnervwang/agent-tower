// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host that took the lock of one that still runs and did not answer (src/agent-host/host.js takeLock())
 * leaves that host what it still holds while it takes on what an earlier host left (adoptLeft(), runners.js
 * inventory()): a program whose checkpoint that host wrote, a program it started that has no checkpoint yet, and the
 * journal of a conversation it has open stay as they are, neither stopped nor removed, and that host goes on writing
 * the journal. The journal of a host that is gone, and one the running host let go of as it handed over, are removed
 * as before. Once that host has gone, the next host to start takes the program on, stops the one with no checkpoint and
 * removes the journal. A program with no checkpoint that the running host let go of (detach()) is stopped as before,
 * and cleanup() leaves alone the one it holds. The earlier host is a process of this check's (a sleep), whose stamp its
 * runners and journals carry.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* An engine (src/engines/contract.js) that takes on no conversation of the runners it is offered and stops them, as an
   engine stops the programs it did not checkpoint; `offered` counts them by the state they kept. */
function stopsWhatItIsOffered(id) {
  const offered = [];
  return {
    offered,
    engine: {
      id, label: id, reportsPending: false,
      owns: () => false,
      program: async () => `/fake/${id}`,
      listSessions: async () => [],
      async createSession() { throw new Error('no conversations here'); },
      async session(cid) { throw new Error(`no conversation ${cid}`); },
      listModels: async () => [],
      async suspend() {},
      async adopt(children) {
        for (const c of children) { offered.push((c.kept && c.kept.which) || ''); c.stop(300); }
        return { conversations: [], start() {} };
      },
      dispose: async () => {},
    },
  };
}

module.exports = async ({ eq, ok, bad, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the runner checks use sh and run on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, runnerDirs } = H('dirs.js');
  const { createRunners } = H('runners.js');
  const { createJournal } = H('journal.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const procStart = require(path.join(root, 'src', 'supervisors', 'proc-start.js'));
  const until = async (f, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(20); } };
  const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (_) { return true; } };
  const loop = ['-c', 'while :; do sleep 0.1; done'];
  const deadPid = cp.spawnSync('true').pid;
  const stampOf = (pid) => ({ instance: `host-${pid}`, pid, start: procStart.startOf(pid), build: 'b0', version: 't', installed: 1 });

  const sleeper = cp.spawn('sleep', ['120'], { stdio: 'ignore' });
  await until(() => procStart.startOf(sleeper.pid));

  /* ── Programs with no checkpoint, held and let go of ── */
  {
    const rd = dirs(tmp('runner-held-bare'));
    const before = createRunners({ d: rd });
    before.setWriter(stampOf(sleeper.pid));
    const start = async () => { const c = before.spawn('sh', loop, { cwd: rd.base, env: process.env }); await new Promise((r) => c.on('spawn', r)); return c; };
    const kept = await start();
    const letGo = await start();
    letGo.detach();
    const readHost = (c) => { try { return JSON.parse(fs.readFileSync(runnerDirs(rd, c.runnerId).host, 'utf8')); } catch (_) { return null; } };
    eq([readHost(kept), readHost(letGo)], [{ writer: stampOf(sleeper.pid) }, { writer: stampOf(sleeper.pid), handedOver: true }],
      'host.json names the host that started the program, and detach() marks it handed over');
    const next = createRunners({ d: rd });
    next.setWriter({ instance: 'next', pid: process.pid, start: procStart.startOf(process.pid), build: 'b1', version: 't', installed: 2 });
    eq(await next.inventory(), [], 'neither program is taken on: one has no checkpoint, and the other is held');
    /* The runner removes its folder once it is released, after the program's exit. */
    await until(() => gone(letGo.pid) && !fs.existsSync(runnerDirs(rd, letGo.runnerId).dir), 15000);
    eq([gone(letGo.pid), fs.existsSync(runnerDirs(rd, letGo.runnerId).dir), gone(kept.pid), fs.existsSync(runnerDirs(rd, kept.runnerId).dir)], [true, false, false, true],
      'the one the running host let go of is stopped and its folder removed; the one it holds goes on');
    eq([await next.cleanup(), gone(kept.pid), fs.existsSync(runnerDirs(rd, kept.runnerId).dir)], [0, false, true], 'cleanup() leaves the one it holds as it is');
    kept.stop(300);
    await until(() => kept.exitCode !== null || !!kept.signalCode, 8000);
  }

  const rd = dirs(tmp('runner-held-host'));
  const logs = [];
  const fake = stopsWhatItIsOffered('opencode');
  const makeHost = () => createHost({ d: rd, version: 't', log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000, runners: createRunners({ d: rd, log: (l) => logs.push(l) }),
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  const ask = (method, params) => remote.askHost(method, { d: rd, params });
  /* The journals of the earlier hosts: one of the host that still runs, which it goes on writing; one of a host that is
     gone; and one the running host let go of as it handed over. */
  const journalOf = (pid) => { const j = createJournal({ dir: rd.conversations }); if (typeof j.setWriter === 'function') j.setWriter(stampOf(pid)); return j; };
  const heldJournal = journalOf(sleeper.pid);
  const heldWriter = heldJournal.start('opencode:held-1', { engine: 'opencode', id: 'held-1', cwd: rd.base, epoch: 'e1', base: [] });
  heldWriter.append(1, { type: 'turnStart', turnId: 't1' });
  const goneWriter = journalOf(deadPid).start('opencode:gone-1', { engine: 'opencode', id: 'gone-1', cwd: rd.base, epoch: 'e1', base: [] });
  goneWriter.append(1, { type: 'turnStart', turnId: 't1' });
  goneWriter.close();
  const handedWriter = heldJournal.start('opencode:handed-1', { engine: 'opencode', id: 'handed-1', cwd: rd.base, epoch: 'e1', base: [] });
  if (typeof handedWriter.handOver === 'function') handedWriter.handOver();
  handedWriter.close();
  const folderOf = (key) => heldJournal.folderOf(key);
  /* The programs of the host that still runs: one it checkpointed, one it started that has no checkpoint yet. */
  const before = createRunners({ d: rd });
  before.setWriter(stampOf(sleeper.pid));
  const start = async () => { const c = before.spawn('sh', loop, { cwd: rd.base, env: process.env }); await new Promise((r) => c.on('spawn', r)); return c; };
  const held = await start();
  held.checkpoint({ engine: 'opencode', which: 'held' });
  const fresh = await start();
  const heldPid = held.pid;
  const freshPid = fresh.pid;

  let host = null;
  try {
    host = makeHost();
    eq(await host.listen(), { listening: true }, 'the next host listens');
    await ask('configure', { engines: {} });
    await host.leftStopped;
    eq([fs.existsSync(folderOf('opencode:held-1')), fs.existsSync(folderOf('opencode:gone-1')), fs.existsSync(folderOf('opencode:handed-1'))], [true, false, false],
      'the journal of a conversation the running host has open stays; the one of a host that is gone and the one the running host let go of are removed');
    eq([gone(heldPid), fs.existsSync(runnerDirs(rd, held.runnerId).dir), gone(freshPid), fs.existsSync(runnerDirs(rd, fresh.runnerId).dir), fake.offered], [false, true, false, true, []],
      'the program the running host checkpointed and the one it started with no checkpoint yet go on, their folders stay, and neither is offered to an engine');
    eq(logs.some((l) => /leaving the journal of opencode:held-1 to the host/.test(l)), true, 'the log says whose the journal it left is');
    heldWriter.append(2, { type: 'turnEnd', turnId: 't1', reason: 'endTurn' });
    const loaded = heldJournal.load(path.basename(folderOf('opencode:held-1')));
    eq(loaded && loaded.events.map((x) => x.ev.type), ['turnStart', 'turnEnd'], 'the running host goes on writing its journal');
    await host.close({});
    host = null;

    /* That host has gone: the next host to start takes on what it left. */
    await new Promise((r) => { sleeper.once('exit', r); sleeper.kill('SIGKILL'); });
    host = makeHost();
    eq(await host.listen(), { listening: true }, 'a host started after that one has gone listens');
    await ask('configure', { engines: {} });
    await host.leftStopped;
    await until(() => gone(heldPid) && gone(freshPid), 15000);
    eq([fake.offered, gone(heldPid), gone(freshPid), fs.existsSync(folderOf('opencode:held-1'))], [['held'], true, true, false],
      'once that host has gone, its checkpointed program is offered to the engine, the one with no checkpoint is stopped, and its journal is removed');
  } catch (e) {
    bad(`leaving a running host what it holds: ${(e && e.stack) || e}; host log: ${logs.slice(-12).join(' | ').slice(0, 2000)}`);
  } finally {
    if (host) await host.close({});
    heldWriter.close();
    if (!gone(sleeper.pid)) sleeper.kill('SIGKILL');
    for (const c of [held, fresh]) { try { c.stop(300); } catch (_) { /* gone */ } }
    await until(() => [held, fresh].every((c) => c.exitCode !== null || !!c.signalCode), 8000);
  }
  ok('the hosts stopped');
};
