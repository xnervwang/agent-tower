// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of its runners (runner.js): spawn() starts an engine's program in a runner of its own and returns
 * an object shaped like child_process.spawn's ChildProcess (stdin, stdout, stderr, pid, exitCode, signalCode, kill(),
 * and 'spawn', 'exit', 'close', 'error'), so that an engine written for child_process works unchanged with this as
 * ctx.spawn (src/engines/contract.js). The program's output reaches it through the runner's socket, from byte 0.
 *
 * A host that finds runners left by a host that stopped (cleanup()) cannot take them over: that needs the engines to
 * read their own state again from the kept output, which they do not do yet. So it stops each one and removes its
 * folder, and a conversation it ran opens again from the engine's record.
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough, Writable } = require('stream');
const { runnerDirs, RUNNER_PROTOCOL } = require('./dirs');
const { privateDir, readJson, writeAtomic } = require('./files');

const START_MS = 15000;
const STOP_GRACE_MS = 10000;

/* Copies runner.js to d.runner unless the same file is there; returns its path. */
function installRunner(d, source = path.join(__dirname, 'runner.js')) {
  const text = fs.readFileSync(source);
  const to = path.join(d.runner, 'runner.js');
  try { if (Buffer.compare(fs.readFileSync(to), text) === 0) return to; } catch (_) { /* not there yet */ }
  privateDir(d.runner);
  writeAtomic(to, text, 0o600);
  return to;
}

/* Opens an authenticated control connection to the runner whose files are `rd`, through its socket `socket`. Resolves
   { sock, ready, send, onMessage } or rejects. */
function connectRunner(socket, key, { timeoutMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    let buf = '';
    let stage = 0;
    const handlers = new Set();
    const t = setTimeout(() => { sock.destroy(); reject(new Error('the runner did not answer')); }, timeoutMs);
    const send = (msg) => { if (!sock.destroyed && sock.writable) sock.write(`${JSON.stringify(msg)}\n`); };
    sock.setEncoding('utf8');
    sock.on('error', (e) => { clearTimeout(t); if (stage < 2) reject(e); });
    sock.on('close', () => { clearTimeout(t); if (stage < 2) reject(new Error('the runner closed the connection')); });
    sock.on('data', (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        let m;
        try { m = JSON.parse(line); } catch (_) { sock.destroy(); return; }
        if (stage === 0 && m.t === 'hello') {
          if (m.protocol !== RUNNER_PROTOCOL) { sock.destroy(); reject(new Error(`the runner speaks protocol ${m.protocol}`)); return; }
          stage = 1;
          send({ t: 'auth', proof: crypto.createHmac('sha256', key).update(String(m.nonce)).digest('hex') });
        } else if (stage === 1 && m.t === 'ready') {
          stage = 2;
          clearTimeout(t);
          resolve({ sock, ready: m, send, onMessage: (fn) => handlers.add(fn) });
        } else if (stage === 2) {
          for (const fn of [...handlers]) fn(m);
        }
      }
    });
  });
}

class RunnerChild extends EventEmitter {
  constructor() {
    super();
    this.pid = undefined;
    this.exitCode = null;
    this.signalCode = null;
    this.killed = false;
    this.runnerId = '';
    this.queue = [];
    this.conn = null;
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    const self = this;
    this.stdin = new Writable({
      write(chunk, enc, cb) { self.out({ t: 'write', data: Buffer.from(chunk, enc).toString('base64') }); cb(); },
      final(cb) { self.out({ t: 'end' }); cb(); },
    });
  }

  out(msg) { if (this.conn) this.conn.send(msg); else this.queue.push(msg); }

  kill(signal = 'SIGTERM') {
    if (this.exitCode !== null || this.signalCode) return false;
    this.killed = true;
    this.out({ t: 'signal', name: String(signal) });
    return true;
  }

  /* Ends the program as the runner does: standard input closed, then the process group stopped. */
  stop(graceMs = STOP_GRACE_MS) { this.out({ t: 'stop', graceMs }); }
}

/*
 * deps: d (dirs.js dirs()), node (the Node to run runners with), nodeEnv (variables the runner itself needs, such as
 * ELECTRON_RUN_AS_NODE), log, spawnProcess (test seam).
 */
function createRunners({ d, node = process.execPath, nodeEnv = {}, log = () => {}, spawnProcess = childProcess.spawn }) {
  const live = new Map();
  let script = '';

  function spawn(command, args = [], opts = {}) {
    const child = new RunnerChild();
    const id = crypto.randomBytes(8).toString('hex');
    const rd = runnerDirs(d, id);
    child.runnerId = id;
    const key = crypto.randomBytes(32).toString('hex');
    const fail = (e) => {
      live.delete(id);
      child.exitCode = child.exitCode === null ? -2 : child.exitCode;
      const err = e instanceof Error ? e : new Error(String(e));
      process.nextTick(() => { child.emit('error', err); child.stdout.end(); child.stderr.end(); child.emit('exit', child.exitCode, null); child.emit('close', child.exitCode, null); });
    };
    try {
      if (!script) script = installRunner(d);
      privateDir(d.runners);
      privateDir(rd.dir);
      fs.writeFileSync(rd.key, `${key}\n`, { mode: 0o600 });
    } catch (e) { fail(e); return child; }
    const spec = Buffer.from(JSON.stringify({ id, command: String(command), args: (args || []).map(String), cwd: opts.cwd || '' })).toString('base64');
    const env = { ...(opts.env || process.env), ...nodeEnv };
    if (nodeEnv.ELECTRON_RUN_AS_NODE) env.AGENT_PLUS_RUNNER_ELECTRON = '1';
    let proc;
    try {
      proc = spawnProcess(node, [script, rd.dir, spec], { detached: true, stdio: 'ignore', env, cwd: opts.cwd || d.base, windowsHide: true });
      proc.on('error', (e) => fail(e));
      proc.unref();
    } catch (e) { fail(e); return child; }
    live.set(id, child);

    const until = Date.now() + START_MS;
    const attempt = () => {
      const meta = readJson(rd.meta);
      const exitNow = readJson(rd.exit);
      if (exitNow && !meta) { fail(new Error(`${path.basename(String(command))} did not start: ${String(exitNow.stderr || '').trim().split('\n').pop() || 'no reason given'}`)); return; }
      if (!meta || !meta.socket) { if (Date.now() > until) fail(new Error('the runner did not start')); else setTimeout(attempt, 50); return; }
      connectRunner(meta.socket, key).then((conn) => {
        child.conn = conn;
        child.pid = conn.ready.pid || undefined;
        conn.onMessage((m) => {
          if (m.t === 'out') child.stdout.write(Buffer.from(String(m.data || ''), 'base64'));
          else if (m.t === 'err') child.stderr.write(Buffer.from(String(m.data || ''), 'base64'));
          else if (m.t === 'exit') {
            child.exitCode = m.code === null || m.code === undefined ? null : m.code;
            child.signalCode = m.signal || null;
            live.delete(id);
            child.stdout.end();
            child.stderr.end();
            child.emit('exit', child.exitCode, child.signalCode);
            child.emit('close', child.exitCode, child.signalCode);
            conn.send({ t: 'release' });
          }
        });
        conn.sock.on('close', () => {
          if (child.exitCode !== null || child.signalCode) return;
          log(`the runner of ${path.basename(String(command))} (process ${child.pid}) went away`);
          live.delete(id);
          child.signalCode = 'SIGKILL';
          child.stdout.end();
          child.stderr.end();
          child.emit('exit', null, 'SIGKILL');
          child.emit('close', null, 'SIGKILL');
        });
        conn.send({ t: 'follow', from: 0 });
        for (const msg of child.queue.splice(0)) conn.send(msg);
        child.emit('spawn');
      }, (e) => { if (Date.now() > until) fail(e); else setTimeout(attempt, 100); });
    };
    setTimeout(attempt, 30);
    return child;
  }

  /* Stops one runner a host that is gone left behind and removes its folder; true when one answered. */
  async function stopLeft(name) {
    const rd = runnerDirs(d, name);
    const meta = readJson(rd.meta);
    let key = '';
    try { key = fs.readFileSync(rd.key, 'utf8').trim(); } catch (_) { key = ''; }
    if (meta && meta.socket && key) {
      try {
        const conn = await connectRunner(meta.socket, key, { timeoutMs: 1500 });
        if (!conn.ready.exit) {
          log(`stopping the runner left by an earlier host: ${meta.command} (process ${conn.ready.pid})`);
          conn.send({ t: 'stop', graceMs: 3000 });
          await new Promise((r) => { conn.onMessage((m) => { if (m.t === 'exit') r(); }); conn.send({ t: 'follow', from: Number.MAX_SAFE_INTEGER }); setTimeout(r, 12000); });
        }
        conn.send({ t: 'release' });
        conn.sock.end();
        return true;
      } catch (_) { /* gone: its folder goes below */ }
    }
    try { fs.rmSync(rd.dir, { recursive: true, force: true }); } catch (_) { /* in use */ }
    return false;
  }

  /* Stops the runners a host that is gone left behind, all at once, and removes their folders; resolves how many
     answered. */
  async function cleanup() {
    let names = [];
    try { names = fs.readdirSync(d.runners); } catch (_) { return 0; }
    const done = await Promise.all(names.filter((name) => !live.has(name)).map((name) => stopLeft(name).catch(() => false)));
    return done.filter(Boolean).length;
  }

  return {
    spawn,
    cleanup,
    /* The runners this host started that still run. */
    count: () => live.size,
    list: () => [...live.values()].map((c) => ({ id: c.runnerId, pid: c.pid || 0 })),
    stopAll() { for (const c of live.values()) c.stop(STOP_GRACE_MS); },
  };
}

module.exports = { createRunners, installRunner, connectRunner, RunnerChild };
