// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in for the conversation host's runners (src/agent-host/runners.js), for the checks of an engine that leaves
 * its programs to the next host: spawn() starts the program as a child of this process and gives a child shaped like
 * a RunnerChild, whose output is also kept here byte for byte, as a runner keeps it; takeOver(prog) gives the next
 * "host" a child of the same program with the checkpoint the last one kept (`kept`) and follow(from). keepFrom(prog, n)
 * drops what the program wrote before byte `n`, as a runner drops its oldest segments, so that a follow from before it
 * gets a `gap` first.
 *
 * Each program is { proc, out (Buffer of its output), state (its checkpoint), states (every checkpoint kept, in order),
 * lines (what was written to its standard input, one per line), kept (for each of those lines, how many checkpoints had
 * been kept before it was written), ends (how many times that input was closed), stops, exited, view (the child reading
 * it now) }. hold(prog) keeps what the program writes from reaching the child reading it, as a slow pipe would, until
 * release(prog) gives it all over, and its exit after that.
 */
const cp = require('child_process');
const { EventEmitter } = require('events');
const { PassThrough, Writable } = require('stream');

function createFakeRunners({ spawnProcess = cp.spawn } = {}) {
  const programs = [];

  function viewOf(prog, kept) {
    const child = new EventEmitter();
    child.pid = prog.proc.pid;
    child.kept = kept;
    child.detached = false;
    child.following = false;
    child.outputStart = 0;
    child.position = 0;
    child.exitCode = null;
    child.signalCode = null;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    let input = '';
    child.stdin = new Writable({
      write(chunk, enc, cb) {
        if (!child.detached && !prog.exited && !prog.inputEnded) {
          input += Buffer.from(chunk, enc).toString('utf8');
          let i;
          while ((i = input.indexOf('\n')) >= 0) { prog.lines.push(input.slice(0, i)); prog.kept.push(prog.states.length); input = input.slice(i + 1); }
          try { prog.proc.stdin.write(chunk); } catch (_) { /* gone */ }
        }
        cb();
      },
      final(cb) {
        if (!child.detached) { prog.ends += 1; prog.inputEnded = true; try { prog.proc.stdin.end(); } catch (_) { /* gone */ } }
        cb();
      },
    });
    child.checkpoint = (state) => {
      if (child.detached) return false;
      prog.state = JSON.parse(JSON.stringify(state));
      prog.states.push(prog.state);
      return true;
    };
    child.detach = () => { child.detached = true; if (prog.view === child) prog.view = null; };
    child.kill = (signal = 'SIGTERM') => { if (prog.exited) return false; try { prog.proc.kill(signal); } catch (_) { /* gone */ } return true; };
    child.stop = (graceMs = 3000) => {
      prog.stops += 1;
      prog.inputEnded = true;
      try { prog.proc.stdin.end(); } catch (_) { /* closed */ }
      const t = setTimeout(() => { try { prog.proc.kill('SIGTERM'); } catch (_) { /* gone */ } }, Math.min(graceMs, 500));
      if (t.unref) t.unref();
    };
    child.follow = (from) => {
      child.following = true;
      const at = Math.max(0, Number(from) || 0);
      child.outputStart = at;
      if (at < prog.keptFrom) child.emit('gap', { from: at, at: prog.keptFrom });
      const start = Math.max(at, prog.keptFrom);
      child.position = start;
      if (start < prog.out.length) child.stdout.write(prog.out.subarray(start));
      child.position = prog.out.length;
      prog.view = child;
      if (!prog.views.includes(child)) prog.views.push(child);
      if (prog.exited) setImmediate(() => ended(prog, child));
    };
    return child;
  }

  function ended(prog, child) {
    if (child.exitCode !== null || child.signalCode) return;
    child.exitCode = prog.exited.code;
    child.signalCode = prog.exited.signal;
    child.stdout.end();
    child.stderr.end();
    child.emit('exit', child.exitCode, child.signalCode);
    child.emit('close', child.exitCode, child.signalCode);
  }

  function spawn(command, args = [], opts = {}) {
    const proc = spawnProcess(command, args, { stdio: ['pipe', 'pipe', 'pipe'], env: opts.env, cwd: opts.cwd || undefined });
    const prog = { proc, out: Buffer.alloc(0), keptFrom: 0, state: null, states: [], lines: [], kept: [], ends: 0, stops: 0, exited: null, view: null, views: [], opts };
    programs.push(prog);
    proc.stdin.on('error', () => {});
    proc.stdout.on('data', (d) => {
      prog.out = Buffer.concat([prog.out, d]);
      const v = prog.view;
      if (v && v.following && !v.detached && !prog.held) { v.stdout.write(d); v.position = prog.out.length; }
    });
    proc.stderr.on('data', (d) => { const v = prog.view; if (v && !v.detached) v.stderr.write(d); });
    /* Every child still reading it hears its exit, as each connection to a runner does. */
    proc.on('exit', (code, signal) => {
      prog.exited = { code, signal };
      setImmediate(() => { if (!prog.held) for (const v of prog.views) if (v.following && !v.detached) ended(prog, v); });
    });
    const child = viewOf(prog, null);
    prog.view = child;
    child.follow(0);
    return child;
  }

  return {
    spawn,
    programs,
    /* The next host's child of `prog`, with its checkpoint, reading nothing until follow(). */
    takeOver(prog) { return viewOf(prog, prog.state ? JSON.parse(JSON.stringify(prog.state)) : null); },
    keepFrom(prog, n) { prog.keptFrom = Math.max(prog.keptFrom, n); },
    hold(prog) { prog.held = true; },
    release(prog) {
      if (!prog.held) return;
      prog.held = false;
      const v = prog.view;
      if (v && v.following && !v.detached && v.position < prog.out.length) { v.stdout.write(prog.out.subarray(v.position)); v.position = prog.out.length; }
      if (prog.exited) setImmediate(() => { for (const x of prog.views) if (x.following && !x.detached) ended(prog, x); });
    },
    /* Stops every program still running. */
    stopAll() { for (const p of programs) if (!p.exited) { try { p.proc.kill('SIGKILL'); } catch (_) { /* gone */ } } },
  };
}

module.exports = { createFakeRunners };
