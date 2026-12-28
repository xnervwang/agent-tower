// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keeper of a command task's run (src/agent-host/command-run.js), with a stand-in for the command's process and a
 * clock the checks move: nothing starts for a claim that is not the run's; keeper.json is there before the command
 * starts; both pipes go to the log and the exit code to the result; the run ends once the shell exits, though a
 * process it left holds the pipes, and says it left one; the log keeps its first part and its last, whole when the
 * output fits; a log that cannot be written leaves the pipes read and the time limit kept; the time the machine
 * sleeps does not count; the time limit and the host's stop.json stop the group, SIGKILL after the grace; a command
 * that cannot start, or a log that is there already, is said so; on Windows the shell is started hidden, not
 * detached, and stopped with taskkill.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

module.exports = async ({ eq, tmp }) => {
  const K = require(path.join(__dirname, '..', '..', 'src', 'agent-host', 'command-run.js'));
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

  function fakeClock(start = 1e12) {
    let t = start, seq = 0;
    const timers = new Map();
    return {
      now: () => t,
      timers: { setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + Math.max(0, Number(ms) || 0), fn }); return id; }, clearTimeout: (id) => { timers.delete(id); } },
      async advance(ms) {
        const end = t + ms;
        for (;;) {
          /* What the keeper does in between sets its timers then: they are looked for after it. */
          await flush();
          let next = null;
          for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at)) next = [id, x];
          if (!next) break;
          t = Math.max(t, next[1].at); timers.delete(next[0]); next[1].fn(); await flush();
        }
        t = end; await flush();
      },
      jump(ms) { t += ms; },
    };
  }
  /* A stand-in for the command's shell. */
  function fakeChild(pid = 777) {
    const c = new EventEmitter();
    c.pid = pid; c.stdout = new PassThrough(); c.stderr = new PassThrough();
    c.exit = (code, signal = null) => c.emit('exit', code, signal);
    return c;
  }
  const LIM = { TICK_MS: 1000, TICK_MAX_MS: 2000, BEAT_MS: 30000, DRAIN_MS: 5000, TERM_GRACE_MS: 10000, KILL_GRACE_MS: 5000, GROUP_POLL_MS: 200, HEAD_CAP: 10, TAIL_CAP: 6, TAIL_KEEP: 8 };
  function setup(over = {}) {
    const dir = tmp('keeper');
    const log = path.join(dir, 'run.log');
    const spec = Object.assign({ format: 1, runId: 'abcabcabcabc-5', nonce: 'n1', log, file: '/bin/sh', args: ['-c', 'x'], cwd: dir, env: { A: '1' }, timeoutMs: 60000 }, over.spec || {});
    fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({ runId: spec.runId, nonce: over.ownerNonce || spec.nonce }));
    const clock = over.clock || fakeClock();
    const child = over.child || fakeChild();
    const calls = { spawn: [], kill: [], taskkill: [] };
    let alive = over.alive || (() => false);
    const k = K.createKeeper({ dir, spec, platform: over.platform || 'linux', now: clock.now, timers: clock.timers, pid: 4242, procStart: (p) => `start-${p}`, limits: Object.assign({}, LIM, over.limits || {}),
      spawn: (file, args, opts) => { calls.spawn.push({ file, args, opts, keeperFirst: fs.existsSync(path.join(dir, 'keeper.json')) }); if (over.spawn) return over.spawn(file, args, opts); return child; },
      killGroup: (pgid, sig) => { calls.kill.push([pgid, sig]); if (over.onKill) over.onKill(sig, child); return true; },
      groupAlive: () => alive(), taskkill: async (p) => { calls.taskkill.push(p); child.exit(1); return true; }, write: over.write });
    return { dir, log, spec, clock, child, calls, k, setAlive: (fn) => { alive = fn; }, result: () => JSON.parse(fs.readFileSync(path.join(dir, `result-${spec.runId}.json`), 'utf8')) };
  }

  /* ── A claim that is not this run's ── */
  {
    const s = setup({ ownerNonce: 'other' });
    eq([await s.k.run(), fs.existsSync(path.join(s.dir, 'keeper.json')), s.calls.spawn.length], [null, false, 0], 'a claim that is not this run\'s starts nothing and writes nothing');
  }

  /* ── A run that ends ── */
  {
    const s = setup();
    const p = s.k.run();
    await flush();
    const sp = s.calls.spawn[0];
    eq([sp.keeperFirst, sp.opts.detached, sp.opts.windowsHide, sp.opts.stdio, sp.opts.env, sp.opts.cwd], [true, true, true, ['ignore', 'pipe', 'pipe'], { A: '1' }, s.dir],
      'keeper.json is there before the command starts, detached, no input, a pipe for each output, with the environment and folder given');
    const meta = JSON.parse(fs.readFileSync(path.join(s.dir, 'keeper.json'), 'utf8'));
    eq([meta.pid, meta.procStart, meta.childPid, meta.pgid, meta.childStart, meta.runId, meta.nonce], [4242, 'start-4242', 777, 777, 'start-777', s.spec.runId, 'n1'], 'keeper.json names the keeper and, once it started, the command and its group');
    s.child.stdout.write('out1\n');
    await flush();
    s.child.stderr.write('err\n');
    await flush();
    await s.clock.advance(3000);
    s.child.exit(2);
    s.child.stdout.end(); s.child.stderr.end();
    await s.clock.advance(400);
    const r = await p;
    eq([r.exitCode, r.signal, r.timedOut, r.stopped, r.startError, r.bytes, r.truncated, r.leftBehind], [2, null, false, null, null, 9, false, false], 'the exit code and the bytes go to the result');
    eq([fs.readFileSync(s.log, 'utf8'), Buffer.from(r.tailB64, 'base64').toString('utf8')], ['out1\nerr\n', 'ut1\nerr\n'],
      'both pipes go to the log as they come, and the result keeps the last bytes');
    eq([(fs.statSync(s.log).mode & 0o777).toString(8), r.activeMs >= 3000 && r.activeMs <= 4000, s.result().runId], ['600', true, s.spec.runId], 'the log is the owner\'s alone, the time counted, the result written whole');
  }

  /* ── The shell exits, a process it left holds the pipes ── */
  {
    const s = setup({ alive: () => true });
    const p = s.k.run();
    await flush();
    s.child.stdout.write('started\n');
    s.child.exit(0);
    await s.clock.advance(5200);
    const r = await p;
    eq([r.exitCode, r.leftBehind, s.calls.kill.length], [0, true, 0], 'the run ends once the shell exits and the pipes are drained for a while; the process left behind is noted, not stopped');
  }

  /* ── The log keeps its first part and its last ── */
  {
    const s = setup();
    const p = s.k.run();
    await flush();
    s.child.stdout.write('0123456789ab');
    await flush();
    s.child.stdout.write('cd');
    s.child.exit(0); s.child.stdout.end(); s.child.stderr.end();
    await s.clock.advance(400);
    const r = await p;
    eq([fs.readFileSync(s.log, 'utf8'), r.truncated], ['0123456789abcd', false], 'output that fits under the cap is kept whole, nothing twice');
  }
  {
    const s = setup();
    const p = s.k.run();
    await flush();
    s.child.stdout.write('0123456789ABCDEFGHIJ');
    await flush();
    s.child.stdout.write('xyz');
    s.child.exit(0); s.child.stdout.end(); s.child.stderr.end();
    await s.clock.advance(400);
    const r = await p;
    eq([fs.readFileSync(s.log, 'utf8'), r.truncated, r.bytes], ['0123456789\n[Agent Tower: 7 bytes of output were left out here]\nHIJxyz', true, 23],
      'longer output keeps its first part, a line saying how much was left out, and its latest bytes, none twice');
  }

  /* ── A log that cannot be written ── */
  {
    let n = 0;
    const s = setup({ write: (fd, buf, off, len) => { n++; if (n > 1) throw new Error('ENOSPC: no space left on device'); return fs.writeSync(fd, buf, off, len); }, spec: { timeoutMs: 5000 } });
    const p = s.k.run();
    await flush();
    s.child.stdout.write('a');
    await flush();
    s.child.stdout.write('b');
    await flush();
    s.child.stdout.write('c');
    await s.clock.advance(6000);
    eq([s.calls.kill[0]], [[777, 'SIGTERM']], 'with the log failing, the pipes are still read and the time limit still stops the command');
    s.child.exit(null, 'SIGTERM');
    await s.clock.advance(6000);
    const r = await p;
    eq([/ENOSPC/.test(r.logError), r.bytes, r.timedOut, r.signal], [true, 3, true, 'SIGTERM'], 'the result says the log could not be written');
  }

  /* ── The time the machine sleeps does not count ── */
  {
    const s = setup({ spec: { timeoutMs: 30 * 60e3 } });
    const p = s.k.run();
    await flush();
    await s.clock.advance(5000);
    s.clock.jump(8 * 3600e3);
    await s.clock.advance(1000);
    const beat = JSON.parse(fs.readFileSync(path.join(s.dir, 'beat.json'), 'utf8'));
    eq([s.calls.kill.length, beat.runId], [0, s.spec.runId], 'eight hours asleep do not use up a 30-minute limit');
    s.child.exit(0); s.child.stdout.end(); s.child.stderr.end();
    await s.clock.advance(400);
    const r = await p;
    eq(r.activeMs < 10000, true, 'and the time counted is the time it ran');
  }

  /* ── The time limit and the host's stop ── */
  {
    const s = setup({ spec: { timeoutMs: 3000 }, alive: () => true });
    const p = s.k.run();
    await flush();
    await s.clock.advance(3500);
    eq(s.calls.kill, [[777, 'SIGTERM']], 'the time limit sends SIGTERM to the group');
    await s.clock.advance(10200);
    eq(s.calls.kill.map((x) => x[1]), ['SIGTERM', 'SIGKILL'], 'and SIGKILL once the grace has gone by with the group still there');
    s.setAlive(() => false);
    s.child.exit(null, 'SIGKILL');
    await s.clock.advance(6000);
    const r = await p;
    eq([r.timedOut, r.stopped, r.signal], [true, null, 'SIGKILL'], 'the result says it timed out');
  }
  {
    const s = setup({ onKill: (sig, child) => { if (sig === 'SIGTERM') child.exit(null, 'SIGTERM'); } });
    const p = s.k.run();
    await flush();
    fs.writeFileSync(path.join(s.dir, 'stop.json'), JSON.stringify({ runId: 'someone-else', reason: 'delete' }));
    await s.clock.advance(1500);
    eq(s.calls.kill.length, 0, 'a stop for another run is not taken');
    fs.writeFileSync(path.join(s.dir, 'stop.json'), JSON.stringify({ runId: s.spec.runId, reason: 'stop-run' }));
    await s.clock.advance(1500);
    s.child.stdout.end(); s.child.stderr.end();
    await s.clock.advance(400);
    const r = await p;
    eq([s.calls.kill, r.stopped, r.timedOut], [[[777, 'SIGTERM']], 'stop-run', false], 'the host\'s stop.json stops the group and the result names why');
  }

  /* ── What cannot start ── */
  {
    const s = setup({ spawn: () => { const c = fakeChild(undefined); c.pid = undefined; setImmediate(() => c.emit('error', new Error('spawn /bin/sh ENOENT'))); return c; } });
    const r = await s.k.run();
    eq([/ENOENT/.test(r.startError), r.exitCode], [true, null], 'a command that cannot start is said so');
  }
  {
    const s = setup();
    fs.writeFileSync(s.log, 'there');
    const r = await s.k.run();
    eq([/^log: /.test(r.startError), s.calls.spawn.length], [true, 0], 'a log that is there already is not written through, and nothing starts');
  }
  if (process.platform !== 'win32') {
    const s = setup();
    fs.symlinkSync(path.join(s.dir, 'elsewhere'), s.log);
    const r = await s.k.run();
    eq([/^log: /.test(r.startError), fs.existsSync(path.join(s.dir, 'elsewhere'))], [true, false], 'nor a link in the log\'s place');
  }

  /* ── Windows ── */
  {
    const s = setup({ platform: 'win32', spec: { file: 'C:\\Windows\\System32\\cmd.exe', args: ['/d', '/s', '/c', '"dir"'], verbatim: true, timeoutMs: 2000 } });
    const p = s.k.run();
    await flush();
    const o = s.calls.spawn[0].opts;
    eq([o.detached, o.windowsHide, o.windowsVerbatimArguments], [false, true, true], 'on Windows the shell is not detached, its console hidden, its arguments verbatim');
    await s.clock.advance(2500);
    s.child.stdout.end(); s.child.stderr.end();
    await s.clock.advance(400);
    const r = await p;
    eq([s.calls.taskkill, s.calls.kill.length, r.timedOut, r.exitCode], [[777], 0, true, 1], 'and stopped with taskkill on its process, not by a group');
  }
  eq(K.taskkillPath({ SystemRoot: 'D:\\Win' }), path.join('D:\\Win', 'System32', 'taskkill.exe'), 'taskkill is the system folder\'s');
};
