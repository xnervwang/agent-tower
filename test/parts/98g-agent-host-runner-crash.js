// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The checkpoints a host's runners keep for a host that comes after it, handed over or not (src/agent-host/runners.js):
 * each carries the writer stamp the host set (setWriter()); detach() marks it handed over, which the next host's
 * inventory() gives as the child's handedOver, and a host that ended without letting go leaves one that is not; a
 * program the host asks to stop (stop(), kill() with SIGTERM) has its checkpoint removed and writes none after, while
 * another signal leaves it; and inventory() leaves alone a runner whose checkpoint another host that still runs wrote
 * and did not let go of, neither taking it nor stopping it, while one whose writer is gone, or this process, is taken.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the runner checks use sh and run on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, runnerDirs } = H('dirs.js');
  const { createRunners } = H('runners.js');
  const procStart = require(path.join(root, 'src', 'supervisors', 'proc-start.js'));
  const until = async (f, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(20); } };
  const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (_) { return true; } };
  const readCp = (rd, child) => { try { return JSON.parse(fs.readFileSync(runnerDirs(rd, child.runnerId).checkpoint, 'utf8')); } catch (_) { return null; } };
  const loop = ['-c', 'while :; do sleep 0.1; done'];
  /* A process that has ended, whose number a stamp names as a host that is gone. */
  const deadPid = cp.spawnSync('true').pid;
  const exited = (c) => c.exitCode !== null || !!c.signalCode;
  /* Waits for `children`, asked to stop, to exit; one that has not by then is killed with the process group it leads
     (runner.js), and waited for until its process is gone, so that neither it nor its runner, which leaves once its
     programs have, runs on after the check. */
  const settle = async (children) => {
    if (await until(() => children.every(exited), 30000)) return;
    for (const c of children) if (!exited(c) && c.pid > 0) { try { process.kill(-c.pid, 'SIGKILL'); } catch (_) { /* gone */ } }
    await until(() => children.every((c) => !(c.pid > 0) || gone(c.pid)), 10000);
  };
  /* Ends the programs a check took on, and waits for each. */
  const end = async (children) => { for (const c of children) { try { c.stop(300); } catch (_) { /* gone */ } } await settle(children); };

  /* ── The writer stamp, a stop, and a signal ── */
  {
    const rd = dirs(tmp('runner-crash-stamp'));
    const runners = createRunners({ d: rd });
    const a = runners.spawn('sh', loop, { cwd: rd.base, env: process.env });
    await new Promise((r) => a.on('spawn', r));
    eq([a.checkpoint({ engine: 'check', n: 1 }), (readCp(rd, a) || {}).writer], [true, undefined], 'before the host sets its stamp a checkpoint is written without one, as an earlier build writes it');
    const stamp = { instance: 'i1', pid: process.pid, start: procStart.startOf(process.pid), build: 'b1', version: 't', installed: 5 };
    runners.setWriter(stamp);
    const kept = a.checkpoint({ engine: 'check', n: 2 }) && readCp(rd, a);
    eq([kept.format, kept.state, kept.writer, kept.handedOver], [1, { engine: 'check', n: 2 }, stamp, undefined], 'a checkpoint carries the state and the host\'s stamp, and is not handed over while the host holds it');
    const b = runners.spawn('sh', loop, { cwd: rd.base, env: process.env });
    await new Promise((r) => b.on('spawn', r));
    b.checkpoint({ engine: 'check' });
    b.kill('SIGUSR1');
    eq(!!readCp(rd, b), true, 'a signal that does not end the program leaves its checkpoint');
    b.kill('SIGTERM');
    eq([readCp(rd, b), b.checkpoint({ engine: 'check', again: true }), readCp(rd, b)], [null, false, null], 'killing it with SIGTERM removes its checkpoint, and none is written after');
    a.stop(300);
    eq([readCp(rd, a), a.checkpoint({ engine: 'check', n: 3 })], [null, false], 'a program asked to stop has its checkpoint removed, and checkpoint() is false from then on');
    await settle([a, b]);
  }

  /* ── Handed over or not, and a writer that still runs ── */
  {
    const rd = dirs(tmp('runner-crash-left'));
    const before = createRunners({ d: rd });
    const sleeper = cp.spawn('sleep', ['60'], { stdio: 'ignore' });
    await until(() => procStart.startOf(sleeper.pid));
    const stampOf = (pid) => ({ instance: `host-${pid}`, pid, start: procStart.startOf(pid), build: 'b0', version: 't', installed: 1 });
    const start = async () => { const c = before.spawn('sh', loop, { cwd: rd.base, env: process.env }); await new Promise((r) => c.on('spawn', r)); return c; };
    before.setWriter(stampOf(deadPid));
    const crashed = await start();
    crashed.checkpoint({ engine: 'check', which: 'crashed' });
    const handed = await start();
    handed.checkpoint({ engine: 'check', which: 'handed' });
    handed.detach();
    before.setWriter(stampOf(sleeper.pid));
    const held = await start();
    held.checkpoint({ engine: 'check', which: 'held' });
    const heldLeft = await start();
    heldLeft.checkpoint({ engine: 'check', which: 'heldLeft' });
    heldLeft.detach();
    before.setWriter({ ...stampOf(process.pid), instance: 'in-this-process' });
    const mine = await start();
    mine.checkpoint({ engine: 'check', which: 'mine' });
    eq([(readCp(rd, handed) || {}).handedOver, (readCp(rd, crashed) || {}).handedOver], [true, undefined], 'detach() marks the checkpoint handed over; one the host did not let go of is not');
    /* The host that held them ends without letting go: its connections close, the programs go on. */
    for (const c of [crashed, held, mine]) c.conn.sock.destroy();
    const heldPid = held.pid;
    const logs = [];
    const next = createRunners({ d: rd, log: (l) => logs.push(l) });
    next.setWriter({ instance: 'next', pid: process.pid, start: procStart.startOf(process.pid), build: 'b1', version: 't', installed: 2 });
    const left = await next.inventory();
    const by = Object.fromEntries(left.map((x) => [x.child.kept.which, x.child]));
    eq(Object.keys(by).sort(), ['crashed', 'handed', 'heldLeft', 'mine'], 'the next host takes on each program whose checkpoint\'s writer is gone, was let go of, or is a host of this process; it leaves the one another running host still holds');
    eq([by.crashed.handedOver, by.handed.handedOver, by.heldLeft.handedOver, by.mine.handedOver], [false, true, true, false], 'each child says whether the earlier host let go of it');
    eq([gone(heldPid), fs.existsSync(runnerDirs(rd, held.runnerId).dir), logs.some((l) => l.includes('still runs and has not let go of it'))], [false, true, true],
      'the program another running host holds is not stopped, its folder stays, and the log says why it was left');
    await new Promise((r) => { sleeper.once('exit', r); sleeper.kill('SIGKILL'); });
    const after = await next.inventory();
    eq(after.map((x) => x.child.kept.which), ['held'], 'once that host has gone, a host that looks again takes the program on');
    await end([...left.map((x) => x.child), ...after.map((x) => x.child)]);
    eq(gone(heldPid), true, 'the programs taken on stop when asked');
  }
};
