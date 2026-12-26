// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A host that takes on the runners an earlier host left (src/agent-host/runners.js inventory()) while its own event
 * loop is busy, as a host is that reads long histories as it starts: the runner's answer waits behind that work, and
 * the connection's timer fires late. That is not a runner that did not answer: the program is taken on. A runner that
 * really does not answer while its program still runs keeps its folder, and its program is neither stopped nor cut
 * off: without the folder no later host could reach the program again, and it would go on with its input open and
 * nobody reading it. Once its program has gone the folder is removed as before. The earlier host here is a host stamp
 * of a process that has exited; the runner that does not answer is a socket of the check's own that never says hello.
 */
const cp = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the runner checks use sh and run on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, runnerDirs } = H('dirs.js');
  const { createRunners, connectRunner } = H('runners.js');
  const until = async (f, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(20); } };
  const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (_) { return true; } };
  const loop = ['-c', 'while :; do sleep 0.1; done'];
  const deadPid = cp.spawnSync('true').pid;
  const stamp = (pid) => ({ instance: `host-${pid}`, pid, start: '1', build: 'b0', version: 't', installed: 1 });
  /* Keeps this process's thread busy for `ms`, as a host's own work does. */
  const busy = (ms) => { const end = Date.now() + ms; while (Date.now() < end) { /* busy */ } };
  const started = [];

  try {
    /* ── the host's thread is busy past the connection's time ── */
    {
      const rd = dirs(tmp('runner-unreached-busy'));
      const before = createRunners({ d: rd });
      before.setWriter(stamp(deadPid));
      const child = before.spawn('sh', loop, { cwd: rd.base, env: process.env });
      started.push(child);
      await new Promise((r) => child.on('spawn', r));
      child.checkpoint({ engine: 'check', which: 'busy' });
      child.detach();
      const rdir = runnerDirs(rd, child.runnerId);
      const meta = JSON.parse(fs.readFileSync(rdir.meta, 'utf8'));
      const key = fs.readFileSync(rdir.key, 'utf8').trim();
      /* The connection's own wait, its thread busy for longer than that wait right after it was asked for. */
      const asked = connectRunner(meta.socket, key, { timeoutMs: 300 }).then((c) => { c.send({ t: 'release' }); c.sock.end(); return 'answered'; }, (e) => `failed: ${e.message}`);
      busy(900);
      eq(await asked, 'answered', 'a runner whose answer came while this process\'s thread was busy past the wait counts as answering');
      /* inventory(), its thread as busy right after it began. */
      const next = createRunners({ d: rd });
      const taking = next.inventory();
      busy(2500);
      const left = await taking;
      eq([left.length, left[0] && left[0].child && left[0].child.kept && left[0].child.kept.which, gone(child.pid)], [1, 'busy', false],
        'the program is taken on: its runner answered while the host\'s thread was busy, and it is neither stopped nor left behind');
      const taken = left[0] && left[0].child;
      if (taken) { taken.stop(300); await until(() => taken.exitCode !== null || !!taken.signalCode, 8000); }
    }

    /* ── a runner that does not answer while its program runs ── */
    {
      const rd = dirs(tmp('runner-unreached-mute'));
      const name = 'f00dfeedf00dfeed';
      const rdir = runnerDirs(rd, name);
      fs.mkdirSync(rdir.dir, { recursive: true });
      /* The runner's socket, where a runner puts it (runner.js socketOf: a short one in the temp folder when the path is
         too long for a Unix socket): it takes the connection and never says hello. */
      const socket = H('runner.js').socketOf(rdir.dir);
      const held = [];
      const mute = net.createServer((s) => { held.push(s); });
      await new Promise((r) => mute.listen(socket, r));
      const prog = cp.spawn('sh', loop, { stdio: 'ignore' });
      started.push(prog);
      fs.writeFileSync(rdir.meta, JSON.stringify({ id: name, protocol: 1, pid: process.pid, childPid: prog.pid, command: 'claude', startedAt: Date.now(), socket }));
      fs.writeFileSync(rdir.key, 'a'.repeat(64));
      fs.writeFileSync(rdir.checkpoint, JSON.stringify({ format: 1, at: Date.now(), state: { engine: 'check', which: 'mute' }, writer: stamp(deadPid) }));
      const logs = [];
      const next = createRunners({ d: rd, log: (l) => logs.push(l) });
      const left = await next.inventory();
      eq([left.length, fs.existsSync(rdir.dir), fs.existsSync(rdir.checkpoint), gone(prog.pid)], [0, true, true, false],
        'a runner that does not answer while its program runs is not taken on, and its folder and checkpoint stay, for a later host to reach it');
      eq(logs.some((l) => /could not reach the runner of claude/.test(l) && new RegExp(`program ${prog.pid}`).test(l)), true,
        'the log says the runner could not be reached and its program goes on');
      eq([await next.cleanup(), fs.existsSync(rdir.dir)], [0, true], 'cleanup() leaves it too, its program still running');
      /* Its program has gone: the folder goes. */
      await new Promise((r) => { prog.once('exit', r); prog.kill('SIGKILL'); });
      eq([await next.inventory(), fs.existsSync(rdir.dir)], [[], false], 'once its program has gone, a runner that does not answer has its folder removed as before');
      for (const s of held) s.destroy();
      await new Promise((r) => mute.close(r));
    }
  } finally {
    for (const c of started) { if (c.exitCode === null && !c.signalCode) { try { if (typeof c.stop === 'function') c.stop(300); else c.kill('SIGKILL'); } catch (_) { /* gone */ } } }
    await until(() => started.every((c) => c.exitCode !== null || !!c.signalCode), 8000);
  }
};
