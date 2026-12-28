// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of its runners (runner.js): spawn() starts an engine's program in a runner and returns an object
 * shaped like child_process.spawn's ChildProcess (stdin, stdout, stderr, pid, exitCode, signalCode, kill(), and
 * 'spawn', 'exit', 'close', 'error'), so that an engine written for child_process works unchanged with this as ctx.spawn
 * (src/engines/contract.js). The program's output reaches it through the runner's socket, from byte 0.
 *
 * A runner process this host started holds more programs while it has room (runner.js `carry`): a program is started
 * in one of them, waiting for one that is starting to be up, and a runner process of its own is started only when
 * none has room or the one asked does not take it. Each program still has its own folder and connection.
 *
 * An engine keeps what it needs to take its program on again in the runner's folder (child.checkpoint(state),
 * checkpoint.json beside the runner's own files, which the runner never reads), at any time while the program runs, so
 * that a host that ends without handing over (a crash) leaves it too. The file is { format, at, state, writer,
 * handedOver }: `writer` the host that wrote it (setWriter(): its instance, process and the start of that process, its
 * build, version and install stamp), `handedOver` set once that host let go of the program (detach()). A program this
 * host asks to stop (stop(), or kill() with SIGTERM or SIGKILL) has its checkpoint removed, and checkpoint() writes no
 * more: no later host takes on a program on its way out. Before the program starts, host.json in the same folder gets
 * { writer } of the host that starts it, and `handedOver` too once that host let go of it, so that a program with no
 * checkpoint yet still names its host.
 *
 * A host that starts finds the runners an earlier one left (inventory()): each whose program still runs and has a
 * checkpoint comes back as a RunnerChild on a new connection, `kept` holding the checkpoint's state and `handedOver`
 * whether that host let go of it, that reads nothing until the engine calls follow(from) with the byte of the output it
 * goes on from. One that another host that still runs holds and has not let go of (heldBy(): a host whose lock was
 * taken as stale while it did not answer), by its checkpoint or, with none that names a host, by host.json, is left to
 * that host, neither taken nor stopped, its folder as it is. The others are stopped and their folders removed. A host
 * that hands over calls detach() on each: the connection closes and the program goes on.
 *
 * A connection's wait for the runner (connectRunner()) counts the time this process could hear the answer: a host that
 * starts reads long histories and keeps its thread busy, and a timer that fires late then fires before the answer
 * waiting behind it is read. Such a timer is set again, so that a runner is not taken for gone because this host was
 * busy. A runner that still does not answer while its program runs (runner.json's childPid, the runner's own pid as
 * well) is neither stopped nor taken on, and its folder stays: its program goes on with its input open, and only that
 * folder lets a later host reach it again; with the folder removed nothing could. Once the program has gone, the folder
 * is removed as before.
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough, Writable } = require('stream');
const { runnerDirs, RUNNER_PROTOCOL } = require('./dirs');
const { privateDir, readJson, writeAtomic, processAlive } = require('./files');
const procStart = require('../supervisors/proc-start');

const START_MS = 15000;
/* How long a program may take to start before the host's log says so. */
const SLOW_START_MS = 5000;
const STOP_GRACE_MS = 10000;
const CHECKPOINT_FORMAT = 1;
/* The signals that end a program, after which its checkpoint is removed (kill()). */
const ENDING = new Set(['SIGTERM', 'SIGKILL']);
/* How long a runner asked to start another program has to say whether it did. */
const CARRY_MS = 5000;
/* A connection's timer that fires this much later than it was set for fired late because this process's thread was
   busy, and is set again, up to LATE_RETRIES times (connectRunner()). */
const LATE_MS = 200;
const LATE_RETRIES = 8;
/* How many programs a runner process being started is taken to hold until it says (runner.js CARRY_MAX): the
   programs started meanwhile wait for it rather than each starting one. */
const CARRY_GUESS = require('./runner').CARRY_MAX;

/* The stamp of the host that holds `x` ({ writer, handedOver }: a runner's checkpoint or host.json, a conversation's
   journal meta.json) when that is another host that still runs: one whose stamp names a process that is not this one,
   of another instance than `self` (this host's stamp, or null), started when the stamp says, and that has not let go of
   it; null otherwise. One host runs in a process, so a stamp of this process is of a host that is no longer one. */
function heldBy(x, self) {
  const w = x && x.writer && typeof x.writer === 'object' ? x.writer : null;
  if (!w || x.handedOver === true) return null;
  const pid = Number(w.pid);
  if (!(pid > 0) || pid === process.pid || (self && w.instance === self.instance)) return null;
  return procStart.alive(pid, w.start) ? w : null;
}

/* Copies runner.js to d.runner/<hash of its bytes>/runner.js unless the same file is there; returns its path. Each
   build's runner script has a file of its own, which no other build writes: two builds whose runner scripts differ,
   with one protocol, start their runners from their own, and neither rewrites the other's (the hosts of two machines
   on one home folder, or an earlier host that hands over one conversation at a time beside the next). */
function installRunner(d, source = path.join(__dirname, 'runner.js')) {
  const text = fs.readFileSync(source);
  const dir = path.join(d.runner, crypto.createHash('sha256').update(text).digest('hex').slice(0, 16));
  const to = path.join(dir, 'runner.js');
  try { if (Buffer.compare(fs.readFileSync(to), text) === 0) return to; } catch (_) { /* not there yet */ }
  privateDir(d.runner);
  privateDir(dir);
  writeAtomic(to, text, 0o600);
  return to;
}

/* Opens an authenticated control connection to the runner whose files are `rd`, through its socket `socket`. Resolves
   { sock, hello, ready, send, onMessage } or rejects. An `out` the runner sent as a frame (runner.js) reaches onMessage
   as `out` messages with the frame's bytes in `raw` in place of `data`, each with the position of its first byte. */
function connectRunner(socket, key, { timeoutMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    /* The pieces of the line not ended yet, joined once its newline comes: an `out` line of base64 carries up to a
       megabyte of the program's output and comes in many chunks, each looked through once. */
    let rest = [];
    /* While the bytes of a frame come: { at, left }, the position of the next one and how many are still to come. Each
       chunk of them goes on as it comes, neither joined nor decoded. */
    let frame = null;
    let stage = 0;
    let hello = null;
    const handlers = new Set();
    /* A timer that fired late is set again: what the runner sent meanwhile is read before it fires next. */
    let setAt = Date.now();
    let again = 0;
    const expire = () => {
      if (Date.now() - setAt - timeoutMs > LATE_MS && again < LATE_RETRIES) {
        again += 1;
        setAt = Date.now();
        t = setTimeout(expire, timeoutMs);
        return;
      }
      sock.destroy();
      reject(new Error('the runner did not answer'));
    };
    let t = setTimeout(expire, timeoutMs);
    const send = (msg) => { if (!sock.destroyed && sock.writable) sock.write(`${JSON.stringify(msg)}\n`); };
    /* One message from the runner; false when it speaks another protocol, and the connection is given up. */
    const take = (m) => {
      if (stage === 0 && m.t === 'hello') {
        if (m.protocol !== RUNNER_PROTOCOL) { sock.destroy(); reject(new Error(`the runner speaks protocol ${m.protocol}`)); return false; }
        stage = 1;
        hello = m;
        send({ t: 'auth', proof: crypto.createHmac('sha256', key).update(String(m.nonce)).digest('hex') });
      } else if (stage === 1 && m.t === 'ready') {
        stage = 2;
        clearTimeout(t);
        resolve({ sock, hello, ready: m, send, onMessage: (fn) => handlers.add(fn) });
      } else if (stage === 2) {
        for (const fn of [...handlers]) fn(m);
      }
      return true;
    };
    sock.on('error', (e) => { clearTimeout(t); if (stage < 2) reject(e); });
    sock.on('close', () => { clearTimeout(t); if (stage < 2) reject(new Error('the runner closed the connection')); });
    sock.on('data', (d) => {
      let from = 0;
      while (from < d.length) {
        if (frame) {
          const n = Math.min(frame.left, d.length - from);
          const at = frame.at;
          frame.at += n;
          frame.left -= n;
          if (!frame.left) frame = null;
          from += n;
          if (!take({ t: 'out', at, raw: d.subarray(from - n, from) })) return;
          continue;
        }
        const nl = d.indexOf(10, from);
        if (nl < 0) { rest.push(from ? d.subarray(from) : d); return; }
        const piece = d.subarray(from, nl);
        from = nl + 1;
        const line = (rest.length ? Buffer.concat([...rest, piece]) : piece).toString('utf8');
        rest = [];
        let m;
        try { m = JSON.parse(line); } catch (_) { sock.destroy(); return; }
        if (stage === 2 && m && m.t === 'out' && m.data === undefined && Number.isSafeInteger(m.at) && Number.isSafeInteger(m.bytes) && m.bytes >= 0) {
          if (m.bytes) frame = { at: m.at, left: m.bytes };
          else if (!take({ t: 'out', at: m.at, raw: Buffer.alloc(0) })) return;
          continue;
        }
        if (!take(m)) return;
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
    /* The byte of the program's output that stdout starts at, and the one it has reached; and how many bytes of output
       the runner had when it was connected to, or the program has written since: for a program an earlier host left,
       what it wrote while no host read it is outputSize less what that host had read. */
    this.outputStart = 0;
    this.position = 0;
    this.outputSize = 0;
    /* What the engine checkpointed of the program, for a child an earlier host left; null otherwise. And whether that
       host let go of it (detach()), rather than ending without doing so. */
    this.kept = null;
    this.handedOver = false;
    this.detached = false;
    /* Set once this host asked the program to stop: its checkpoint is gone and no other is written. */
    this.stopAsked = false;
    this.checkpointFile = '';
    /* host.json in the runner's folder, which names the host that started the program (createRunners spawn()). */
    this.hostFile = '';
    /* The writer stamp of the host (createRunners setWriter()), or null. */
    this.stampOf = () => null;
    /* The runner's socket and key, by which another program is started in the same process (createRunners). */
    this.socket = '';
    this.key = '';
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
    if (ENDING.has(String(signal))) this.dropCheckpoint();
    this.out({ t: 'signal', name: String(signal) });
    return true;
  }

  /* Ends the program as the runner does: standard input closed, then the process group stopped. */
  stop(graceMs = STOP_GRACE_MS) { this.dropCheckpoint(); this.out({ t: 'stop', graceMs }); }

  /* Keeps `state` (JSON) with the runner, for a host that takes the program on later (`kept`): at any time while the
     program runs, the last one standing. False when it was not written: the child is not a runner's, it was let go of
     or asked to stop, or the file could not be written, the one before it staying as it was. */
  checkpoint(state) {
    if (!this.checkpointFile || this.detached || this.stopAsked) return false;
    let writer = null;
    try { writer = this.stampOf(); } catch (_) { writer = null; }
    try { writeAtomic(this.checkpointFile, JSON.stringify({ format: CHECKPOINT_FORMAT, at: Date.now(), state, ...(writer ? { writer } : {}) })); return true; } catch (_) { return false; }
  }

  /* No later host takes the program on: it is on its way out. */
  dropCheckpoint() {
    if (this.stopAsked) return;
    this.stopAsked = true;
    if (this.checkpointFile) { try { fs.unlinkSync(this.checkpointFile); } catch (_) { /* none written */ } }
  }

  /* Lets go of the program without stopping it: the next host takes it on, its checkpoint and host.json marked as
     handed over. */
  detach() {
    if (this.detached) return;
    this.detached = true;
    this.queue.length = 0;
    if (this.checkpointFile && !this.stopAsked) {
      const cp = readJson(this.checkpointFile);
      if (cp && cp.format === CHECKPOINT_FORMAT && cp.state) { try { writeAtomic(this.checkpointFile, JSON.stringify({ ...cp, handedOver: true })); } catch (_) { /* read as a crash's */ } }
    }
    if (this.hostFile) {
      const h = readJson(this.hostFile);
      if (h && h.writer) { try { writeAtomic(this.hostFile, JSON.stringify({ ...h, handedOver: true })); } catch (_) { /* read as a crash's */ } }
    }
    if (this.conn) { try { this.conn.sock.end(); } catch (_) { /* gone */ } }
  }
}

/* Wires `child` to the runner connection `conn`: its output comes to stdout and stderr, its exit to 'exit' and 'close'
   (then the runner is released), and a connection lost before that is taken as the program gone, unless the child was
   detached. */
function wire(child, conn, { log, onGone, name }) {
  child.conn = conn;
  child.pid = conn.ready.pid || undefined;
  child.outputSize = Math.max(0, Number(conn.ready.size) || 0);
  let expected = -1;
  /* Set once the runner said the program exited: a program the system could not start exits with neither a code nor a
     signal, and the runner's connection closing after that is not a second end. */
  let ended = false;
  conn.onMessage((m) => {
    if (m.t === 'out') {
      const buf = Buffer.isBuffer(m.raw) ? m.raw : Buffer.from(String(m.data || ''), 'base64');
      if (expected >= 0 && m.at !== expected) child.emit('gap', { from: expected, at: m.at });
      expected = m.at + buf.length;
      child.position = expected;
      if (expected > child.outputSize) child.outputSize = expected;
      child.stdout.write(buf);
    } else if (m.t === 'gap') {
      child.emit('gap', { from: expected, at: m.from });
      expected = m.from;
    } else if (m.t === 'err') child.stderr.write(Buffer.from(String(m.data || ''), 'base64'));
    else if (m.t === 'exit') {
      ended = true;
      child.exitCode = m.code === null || m.code === undefined ? null : m.code;
      child.signalCode = m.signal || null;
      onGone();
      child.stdout.end();
      child.stderr.end();
      /* A program the system could not start has its 'error' first, as child_process gives it, so that the engine says
         why (no such file, not executable) rather than only that it exited. */
      if (m.error && typeof m.error === 'object') {
        const e = m.error;
        const err = Object.assign(new Error(String(e.message || 'the program could not be started')),
          { code: e.code || undefined, errno: e.errno ?? undefined, syscall: e.syscall || undefined, path: e.path || undefined });
        if (child.listenerCount('error')) child.emit('error', err); else log(`${name} could not be started: ${err.message}`);
      }
      child.emit('exit', child.exitCode, child.signalCode);
      child.emit('close', child.exitCode, child.signalCode);
      conn.send({ t: 'release' });
    }
  });
  conn.sock.on('close', () => {
    if (ended || child.exitCode !== null || child.signalCode) return;
    onGone();
    if (child.detached) return;
    log(`the runner of ${name} (process ${child.pid}) went away`);
    child.signalCode = 'SIGKILL';
    child.stdout.end();
    child.stderr.end();
    child.emit('exit', null, 'SIGKILL');
    child.emit('close', null, 'SIGKILL');
  });
  return (from) => {
    expected = Math.max(0, Number(from) || 0);
    child.outputStart = expected;
    child.position = expected;
    /* A runner that sends frames (runner.js) is asked for them. */
    conn.send({ t: 'follow', from: expected, ...(conn.hello && conn.hello.frames >= 1 ? { frames: true } : {}) });
  };
}

/*
 * deps: d (dirs.js dirs()), node (the Node to run runners with), nodeEnv (variables the runner itself needs, such as
 * ELECTRON_RUN_AS_NODE), log, spawnProcess and startMs (test seams: in place of child_process.spawn and START_MS).
 */
function createRunners({ d, node = process.execPath, nodeEnv = {}, log = () => {}, spawnProcess = childProcess.spawn, startMs = START_MS }) {
  const live = new Map();
  /* The host's writer stamp for the checkpoints (setWriter()), null until it is set. */
  let writer = null;
  const stampOf = () => writer;
  /* Called each time one of this host's runners is gone (onGone()). */
  const goneListeners = new Set();
  /*
   * The runner processes this host started, to start more programs in: each { members, the programs it holds that
   * connected; slots, those and the ones being started in it; max, how many it takes (its hello's `carries`); up, a
   * Promise of whether it can be asked, settled once its first program connected or failed; gone }.
   */
  const hubs = new Set();
  const leaveHub = (child) => {
    const h = child.hub;
    if (!h) return;
    child.hub = null;
    h.members.delete(child);
    h.slots -= 1;
    if (h.slots <= 0) { h.gone = true; hubs.delete(h); if (h.settle) h.settle(false); }
  };
  const left = (id) => {
    const child = live.get(id);
    if (!live.delete(id)) return;
    leaveHub(child);
    for (const fn of [...goneListeners]) { try { fn(); } catch (_) { /* the next one is still told */ } }
  };
  let script = '';

  const roomIn = () => [...hubs].find((h) => !h.gone && h.slots < h.max) || null;
  /* A program of `hub` still connected, through whose socket the process is asked. */
  const contactOf = (hub) => [...hub.members].find((c) => c.conn && !c.conn.sock.destroyed && !c.detached && c.exitCode === null && !c.signalCode && c.socket && c.key) || null;
  /*
   * Asks the process `hub` holds to start the program of folder `dir` too (runner.js `carry`). Resolves 'started';
   * 'failed', when it tried and exit.json in `dir` says why; 'refused', when nothing was started and the program wants
   * a runner of its own; 'unknown', when no answer came after the asking, and the program is looked for as started.
   */
  async function carryInto(hub, dir, spec, env) {
    if (!(await hub.up)) return 'refused';
    const m = contactOf(hub);
    if (!m) return 'refused';
    let conn;
    try { conn = await connectRunner(m.socket, m.key, { timeoutMs: 3000 }); } catch (_) { return 'refused'; }
    if (!(conn.hello && conn.hello.carries > 0) || conn.sock.destroyed || !conn.sock.writable) { try { conn.sock.end(); } catch (_) { /* gone */ } return 'refused'; }
    return new Promise((resolve) => {
      let t = null;
      const done = (r) => { clearTimeout(t); try { conn.sock.end(); } catch (_) { /* gone */ } resolve(r); };
      t = setTimeout(() => done('unknown'), CARRY_MS);
      conn.onMessage((x) => { if (x && x.t === 'carried' && x.dir === dir) done(x.ok === true ? 'started' : x.refused === true ? 'refused' : 'failed'); });
      conn.sock.on('close', () => done('unknown'));
      conn.send({ t: 'carry', dir, spec, env });
    });
  }

  function spawn(command, args = [], opts = {}) {
    const child = new RunnerChild();
    const id = crypto.randomBytes(8).toString('hex');
    const rd = runnerDirs(d, id);
    child.runnerId = id;
    child.checkpointFile = rd.checkpoint;
    child.hostFile = rd.host;
    child.stampOf = stampOf;
    const key = crypto.randomBytes(32).toString('hex');
    const name = path.basename(String(command));
    const asked = Date.now();
    /* A start fails once: the runner process that could not be started, say, is not looked for as started after. */
    let failed = false;
    const fail = (e) => {
      if (failed) return;
      failed = true;
      log(`${name} (runner ${id}) did not start after ${Date.now() - asked} ms: ${(e && e.message) || e}`);
      const h = child.hub;
      if (h && h.settle && !h.members.size) h.settle(false);
      left(id);
      child.exitCode = child.exitCode === null ? -2 : child.exitCode;
      const err = e instanceof Error ? e : new Error(String(e));
      process.nextTick(() => { child.emit('error', err); child.stdout.end(); child.stderr.end(); child.emit('exit', child.exitCode, null); child.emit('close', child.exitCode, null); });
    };
    try {
      if (!script) script = installRunner(d);
      privateDir(d.runners);
      privateDir(rd.dir);
      /* Before the key, which a host that looks at the folder meanwhile would otherwise read as a runner left over. */
      if (writer) { try { writeAtomic(rd.host, JSON.stringify({ writer })); } catch (e) { log(`${name} (runner ${id}): writing which host started it: ${e.message}`); } }
      fs.writeFileSync(rd.key, `${key}\n`, { mode: 0o600 });
    } catch (e) { fail(e); return child; }
    /* opts.keepSegments: how many segments of the output the runner keeps (runner.js), for a program whose output many
       conversations share. */
    const keepSegments = Number.isInteger(opts.keepSegments) && opts.keepSegments > 0 ? { keepSegments: opts.keepSegments } : {};
    const spec = Buffer.from(JSON.stringify({ id, command: String(command), args: (args || []).map(String), cwd: opts.cwd || '', ...keepSegments })).toString('base64');
    const env = { ...(opts.env || process.env), ...nodeEnv };
    if (nodeEnv.ELECTRON_RUN_AS_NODE) env.AGENT_TOWER_RUNNER_ELECTRON = '1';
    live.set(id, child);

    let until = 0;
    const attempt = () => {
      if (failed) return;
      const meta = readJson(rd.meta);
      const exitNow = readJson(rd.exit);
      if (exitNow && !meta) { fail(new Error(`${path.basename(String(command))} did not start: ${String(exitNow.stderr || '').trim().split('\n').pop() || 'no reason given'}`)); return; }
      if (!meta || !meta.socket) { if (Date.now() > until) fail(new Error('the runner did not start')); else setTimeout(attempt, 50); return; }
      connectRunner(meta.socket, key).then((conn) => {
        const follow = wire(child, conn, { log, onGone: () => left(id), name: path.basename(String(command)) });
        child.socket = meta.socket;
        child.key = key;
        const h = child.hub;
        if (h) {
          h.members.add(child);
          /* Its first program says how many the process takes. */
          if (h.settle) { h.max = conn.hello && conn.hello.carries > 0 ? Math.max(1, Number(conn.hello.carries) || 1) : 1; h.settle(h.max > 1); }
        }
        follow(0);
        for (const msg of child.queue.splice(0)) conn.send(msg);
        /* A start this slow is worth a line: what was written to the program meanwhile waited for it. */
        if (Date.now() - asked >= SLOW_START_MS) log(`${name} (runner ${id}, process ${child.pid}) started ${Date.now() - asked} ms after it was asked for`);
        child.emit('spawn');
      }, (e) => { if (Date.now() > until) fail(e); else setTimeout(attempt, 100); });
    };
    const begin = () => { until = Date.now() + startMs; setTimeout(attempt, 30); };
    /* A runner process of its own, which later programs may be started in. Its folder is the host's, so that it holds
       no conversation's folder for longer than that conversation's program runs. */
    const own = () => {
      const h = { members: new Set(), slots: 1, max: CARRY_GUESS, gone: false, up: null, settle: null };
      h.up = new Promise((r) => { h.settle = (v) => { h.settle = null; if (!v) { h.gone = true; } r(v); }; });
      hubs.add(h);
      child.hub = h;
      let proc;
      try {
        proc = spawnProcess(node, [script, rd.dir, spec], { detached: true, stdio: 'ignore', env, cwd: d.base, windowsHide: true });
        proc.on('error', (e) => fail(e));
        proc.unref();
      } catch (e) { fail(e); return; }
      begin();
    };
    const hub = roomIn();
    if (!hub) own();
    else {
      hub.slots += 1;
      child.hub = hub;
      carryInto(hub, rd.dir, spec, env).then((r) => {
        if (r === 'unknown') log(`${name} (runner ${id}): the runner asked to start it too did not answer; looking for it as started`);
        if (child.exitCode !== null) return;
        if (r === 'refused') { leaveHub(child); own(); } else begin();
      }, () => { leaveHub(child); own(); });
    }
    return child;
  }

  /* Whether the program of the runner whose runner.json is `meta` still runs, in a runner process that still runs. */
  const programRuns = (meta) => !!meta && Number.isInteger(meta.childPid) && processAlive(meta.childPid) && Number.isInteger(meta.pid) && processAlive(meta.pid);
  /* Logs that the runner of folder `name` could not be reached while its program runs, and why (`e`). */
  const unreached = (name, meta, e, what) => log(`could not reach the runner of ${meta.command || 'a program'} (runner ${name}, process ${meta.pid}, program ${meta.childPid}) ${what}: ${(e && e.message) || e}; its program goes on, and its folder stays for a later host to reach it`);

  /* Stops one runner a host that is gone left behind and removes its folder; true when one answered. One that does not
     answer while its program runs is left as it is (programRuns()). */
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
      } catch (e) {
        if (programRuns(meta)) { unreached(name, meta, e, 'to stop it'); return false; }
        /* gone: its folder goes below */
      }
    }
    try { fs.rmSync(rd.dir, { recursive: true, force: true }); } catch (_) { /* in use */ }
    return false;
  }

  /* The stamp of another host that still runs and holds the runner of folder `rd` (heldBy()), by its checkpoint `cp`
     when that names a host, else by its host.json; null when none does. */
  const holderOf = (rd, cp) => heldBy(cp && cp.writer ? cp : readJson(rd.host), writer);

  /*
   * The runners a host that is gone left behind: [{ engine, child }] for each whose program runs and whose engine
   * checkpointed it (`child` a RunnerChild with `kept`, `handedOver` and follow(from), counted as this host's), all at
   * once; one that another host that still runs holds (holderOf()) is left alone, with a checkpoint or not; the others
   * are stopped and their folders removed.
   */
  async function inventory() {
    let names = [];
    try { names = fs.readdirSync(d.runners); } catch (_) { return []; }
    const found = await Promise.all(names.filter((name) => !live.has(name)).map(async (name) => {
      const rd = runnerDirs(d, name);
      const meta = readJson(rd.meta);
      const cp = readJson(rd.checkpoint);
      const state = cp && cp.format === CHECKPOINT_FORMAT && cp.state && typeof cp.state === 'object' ? cp.state : null;
      const holder = holderOf(rd, cp);
      if (holder) {
        log(`leaving the runner of ${(meta && meta.command) || 'a program'} (runner ${name}${state ? '' : ', no checkpoint'}) to the host ${holder.instance || 'unknown'} (process ${holder.pid}), which still runs and has not let go of it`);
        return null;
      }
      let key = '';
      try { key = fs.readFileSync(rd.key, 'utf8').trim(); } catch (_) { key = ''; }
      if (!state || typeof state.engine !== 'string' || !meta || !meta.socket || !key) { await stopLeft(name).catch(() => false); return null; }
      let conn;
      try { conn = await connectRunner(meta.socket, key, { timeoutMs: 1500 }); } catch (e) {
        /* Not stopped when its program runs: a second connection that answers would stop a program kept to be taken on. */
        if (programRuns(meta)) { unreached(name, meta, e, 'to take its program on'); return null; }
        await stopLeft(name).catch(() => false);
        return null;
      }
      if (conn.ready.exit) { conn.send({ t: 'release' }); conn.sock.end(); return null; }
      const child = new RunnerChild();
      child.runnerId = name;
      child.checkpointFile = rd.checkpoint;
      child.hostFile = rd.host;
      child.stampOf = stampOf;
      child.kept = state;
      child.handedOver = cp.handedOver === true;
      const follow = wire(child, conn, { log, onGone: () => left(name), name: String(meta.command || 'program') });
      child.following = false;
      child.follow = (from) => { child.following = true; follow(from); for (const msg of child.queue.splice(0)) conn.send(msg); };
      /* Stopping one that reads nothing yet: it reads from the end, so that its exit comes and it is released. */
      child.stop = (graceMs) => { if (!child.following) child.follow(Number.MAX_SAFE_INTEGER); RunnerChild.prototype.stop.call(child, graceMs); };
      live.set(name, child);
      log(`found the runner an earlier host left of ${meta.command} (process ${conn.ready.pid}), checkpointed by ${state.engine}${child.handedOver ? '' : ', not handed over'}`);
      return { engine: state.engine, child };
    }));
    return found.filter(Boolean);
  }

  /* Stops the runners a host that is gone left behind, all at once, and removes their folders, leaving those another
     host that still runs holds (holderOf()); resolves how many answered. */
  async function cleanup() {
    let names = [];
    try { names = fs.readdirSync(d.runners); } catch (_) { return 0; }
    const left = names.filter((name) => !live.has(name)).filter((name) => { const rd = runnerDirs(d, name); return !holderOf(rd, readJson(rd.checkpoint)); });
    const done = await Promise.all(left.map((name) => stopLeft(name).catch(() => false)));
    return done.filter(Boolean).length;
  }

  return {
    spawn,
    cleanup,
    inventory,
    /* The stamp each checkpoint written from now on carries: { instance, pid, start, build, version, installed }. */
    setWriter(stamp) { writer = stamp && typeof stamp === 'object' ? { ...stamp } : null; },
    /* The runners this host started that still run. */
    count: () => live.size,
    /* Calls fn each time one of them is gone, its program having exited or never started; returns a function that
       stops calling it. */
    onGone(fn) { goneListeners.add(fn); return () => { goneListeners.delete(fn); }; },
    list: () => [...live.values()].map((c) => ({ id: c.runnerId, pid: c.pid || 0 })),
    /* Asks the runner of each program this host started to stop it; resolves once each of those programs has exited,
       or after waitMs. Its exit releases the runner, so a host that waits for this before it exits leaves no runner
       waiting for a release (runner.js). */
    stopAll({ waitMs = 0 } = {}) {
      const all = [...live.values()].filter((c) => !c.detached);
      for (const c of all) c.stop(STOP_GRACE_MS);
      if (!(waitMs > 0) || !all.length) return Promise.resolve();
      const ended = (c) => new Promise((r) => { if (c.exitCode !== null || c.signalCode) r(); else c.once('exit', () => r()); });
      let timer = null;
      return Promise.race([Promise.all(all.map(ended)), new Promise((r) => { timer = setTimeout(r, waitMs); })]).finally(() => clearTimeout(timer));
    },
  };
}

module.exports = { createRunners, installRunner, connectRunner, heldBy, RunnerChild, CHECKPOINT_FORMAT };
