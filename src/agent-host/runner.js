// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The runner: a small process that holds the standard input and output of engine programs (opencode acp, claude, codex
 * app-server), so that a program goes on when the conversation host stops, crashes or is replaced. It knows nothing of
 * a program's protocol. It uses only Node's own modules and its protocol (RUNNER_PROTOCOL) is meant to stay as it is:
 * a host of any later version still has to speak it to the runners already running.
 *
 *   <node> runner.js <runner folder> <spec>
 *
 * starts one program; a host may then have the same process start up to CARRY_MAX programs in all (`carry` below), so
 * that a host with many conversations does not run a Node process for each of them. Each program keeps a folder, a
 * key, a socket and a control protocol of its own, as if it had a runner of its own; what is said below is of one
 * program and its folder. The process exits once every program it started has been released or has left.
 *
 * <spec> is base64 of JSON { id, command, args, cwd, keepSegments? }: keepSegments, when it is a whole number above 0,
 * is how many segments of the output are kept in place of SEGMENTS_KEPT (SEGMENTS_MAX at most), for a program whose
 * output many conversations share; a runner from before it reads the spec without it. The program gets the runner's
 * environment, less
 * AGENT_TOWER_RUNNER_ELECTRON and, when that is set, ELECTRON_RUN_AS_NODE (which only the runner needed). The folder
 * (dirs.js runnerDirs) holds `key`, written by the host before the start, and the runner writes there:
 *
 *   runner.json        { id, protocol, pid, childPid, command, startedAt, socket }
 *   out-<offset>.log   the program's standard output, byte for byte, in segments of SEGMENT bytes; <offset> is the
 *                      position of the segment's first byte in the whole output, and the newest SEGMENTS_KEPT are kept
 *   exit.json          { code, signal, size, at, stderr, error? } once the program has exited; `error`, when the system
 *                      could not start it (child_process's 'error'), is { message, code, errno, syscall, path }
 *
 * The program is the leader of a process group of its own (Linux, macOS), so that stopping it stops what it started.
 *
 * Control connections come on the runner's socket, one JSON object per line ("t" names each):
 *
 *   runner → hello { protocol, id, nonce }        the first line
 *   host → auth { proof }                         proof = HMAC-SHA256(key, nonce) in hex; anything else ends it
 *   runner → ready { pid, size, exit }            pid: the program's; size: the bytes of output so far; exit: null or
 *                                                 what exit.json holds
 *   host → follow { from, frames? }               the output from byte `from` on, then as it comes:
 *   runner → out { at, data }                     data: base64 of the bytes from position `at`; to a host that
 *                                                 followed with `frames`, out { at, bytes } instead, the line followed
 *                                                 by those `bytes` bytes as they are, which the host reads without
 *                                                 decoding a line of base64
 *   runner → gap { from }                         the output before `from` is no longer kept
 *   runner → err { data }                         standard error as it comes (not kept, past a short tail); what the
 *                                                 program wrote before any host followed comes first, on the first
 *                                                 follow, so that what it says as it starts reaches the host's log
 *   runner → exit { code, signal, error? }        the program has exited, after the last `out`; `error` as in exit.json
 *   host → write { data } / end                   bytes (base64) to the program's standard input / closes it
 *   host → signal { name }                        sends a signal to the program's process group
 *   host → stop { graceMs }                       closes standard input, waits graceMs, then SIGTERM to the group, 5 s
 *                                                 later SIGKILL; on Windows taskkill /T /F
 *   host → release                                once the program has exited: the runner removes its folder, and the
 *                                                 process exits once it holds no other program
 *   host → carry { dir, spec, env }               starts another program in this process: `dir` a folder beside this
 *                                                 one with its `key` written, `spec` as on the command line, `env` the
 *                                                 program's environment as the runner's own would be
 *   runner → carried { dir, ok, refused?, error? } ok: started, as a runner of its own would have; refused: nothing was
 *                                                 started (a full or stopping process, or a folder elsewhere), and the
 *                                                 host starts a runner for it; error: the start failed as it would have
 *                                                 in a runner of its own, and exit.json in `dir` says why
 *
 * `hello` also carries `carries`, the most programs the process takes in all (CARRY_MAX), and `frames` (1), that it
 * sends output as frames to a host that asks; a runner that does not say so is not asked to carry, or for frames, and
 * a host that does not ask for frames gets base64 as before. An error in what the runner does for one program (writing
 * its output, reading it back) stops that program rather than the process; a connection whose follow could not read
 * the output back gets a gap up to its end and then follows, so that the exit reaches it.
 *
 * After the program exits the runner waits up to KEEP_MS for a host to release it, then lets it go and leaves the folder.
 * A runner that was asked to stop its program (`stop`, or SIGTERM to the runner) does not wait: once the program has
 * exited and no host is connected, it removes its folder and exits as if released. A host that stops tends to exit
 * before the exit of a program it stopped reaches it, and no host has a use for a stopped program.
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');

const RUNNER_PROTOCOL = 1;
const SEGMENT = 16 * 1024 * 1024;
const SEGMENTS_KEPT = 4;
const SEGMENTS_MAX = 64;
/* How many segments the program of `spec` keeps. */
const segmentsKept = (spec) => (spec && Number.isInteger(spec.keepSegments) && spec.keepSegments > 0 ? Math.min(spec.keepSegments, SEGMENTS_MAX) : SEGMENTS_KEPT);
const KEEP_MS = 10 * 60 * 1000;
const CHUNK = 1024 * 1024;
const STDERR_TAIL = 16 * 1024;
/* The most of the standard error written before any host followed that the first follow is sent. */
const STDERR_EARLY = 64 * 1024;
const MAX_LINE = 64 * 1024 * 1024;
/* The most programs one runner process holds. */
const CARRY_MAX = 8;

/* The programs this process holds, each the run() that started it; the process exits once none is left. */
const held = new Set();
let signalsHooked = false;

function socketOf(dir) {
  if (process.platform === 'win32') {
    let user = '';
    try { user = require('os').userInfo().username; } catch (_) { user = process.env.USERNAME || ''; }
    return `\\\\.\\pipe\\agent-tower-runner-${crypto.createHash('sha256').update(`${user}\0${path.join(dir, 'runner.sock')}`).digest('hex').slice(0, 16)}`;
  }
  const p = path.join(dir, 'runner.sock');
  if (Buffer.byteLength(p) <= 100) return p;
  let user = '';
  try { user = require('os').userInfo().username; } catch (_) { user = process.env.USER || ''; }
  return path.join(require('os').tmpdir(), `agent-tower-runner-${crypto.createHash('sha256').update(`${user}\0${p}`).digest('hex').slice(0, 16)}.sock`);
}

function run(dir, specText, programEnv = process.env) {
  const spec = JSON.parse(Buffer.from(String(specText), 'base64').toString('utf8'));
  const key = fs.readFileSync(path.join(dir, 'key'), 'utf8').trim();
  const env = { ...programEnv };
  if (env.AGENT_TOWER_RUNNER_ELECTRON) { delete env.ELECTRON_RUN_AS_NODE; delete env.AGENT_TOWER_RUNNER_ELECTRON; }
  const socket = socketOf(dir);
  const keep = segmentsKept(spec);
  const conns = new Set();
  let size = 0;
  let segStart = 0;
  let segFd = null;
  let exit = null;
  let stderrTail = '';
  /* Standard error that came while no host followed yet, for the first one that does; null once it has been sent. */
  let early = [];
  let earlyBytes = 0;
  let released = false;
  /* Set once the runner was asked to stop its program. */
  let stopping = false;
  let finished = false;
  const self = { stop: (graceMs) => stop(graceMs) };

  const send = (c, msg) => { if (!c.destroyed && c.writable) { try { c.write(`${JSON.stringify(msg)}\n`); } catch (_) { /* gone */ } } };
  /* Output from position `at`, as a frame to a host that asked for frames (follow), else as base64. */
  const sendOut = (c, at, buf) => {
    if (!c.frames) { send(c, { t: 'out', at, data: buf.toString('base64') }); return; }
    if (!c.destroyed && c.writable) { try { c.write(`{"t":"out","at":${at},"bytes":${buf.length}}\n`); c.write(buf); } catch (_) { /* gone */ } }
  };
  const segments = () => fs.readdirSync(dir).map((n) => /^out-(\d+)\.log$/.exec(n)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b);

  function openSegment(at) {
    if (segFd !== null) fs.closeSync(segFd);
    segStart = at;
    segFd = fs.openSync(path.join(dir, `out-${at}.log`), 'a', 0o600);
    const all = segments();
    for (const old of all.slice(0, Math.max(0, all.length - keep))) { try { fs.unlinkSync(path.join(dir, `out-${old}.log`)); } catch (_) { /* gone */ } }
  }
  openSegment(0);

  const child = childProcess.spawn(spec.command, Array.isArray(spec.args) ? spec.args : [], {
    cwd: spec.cwd || undefined, env, stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true,
  });
  child.stdin.on('error', () => {});
  fs.writeFileSync(path.join(dir, 'runner.json'), JSON.stringify({ id: spec.id, protocol: RUNNER_PROTOCOL, pid: process.pid, childPid: child.pid || 0,
    command: path.basename(String(spec.command)), startedAt: Date.now(), socket }), { mode: 0o600 });

  /* What fails in the runner's work for this program stops the program, as it would end with a runner of its own. */
  const guarded = (fn) => (...a) => {
    try { fn(...a); } catch (e) { stderrTail = `${stderrTail}${(e && e.message) || e}\n`.slice(-STDERR_TAIL); stop(0); }
  };
  child.stdout.on('data', guarded((buf) => {
    const at = size;
    if (size - segStart >= SEGMENT) openSegment(size);
    fs.writeSync(segFd, buf);
    size += buf.length;
    for (const c of conns) if (c.following) sendOut(c, at, buf);
  }));
  child.stderr.on('data', (buf) => {
    stderrTail = (stderrTail + buf.toString('utf8')).slice(-STDERR_TAIL);
    if (early && earlyBytes < STDERR_EARLY) {
      const part = buf.subarray(0, STDERR_EARLY - earlyBytes);
      early.push(part);
      earlyBytes += part.length;
    }
    for (const c of conns) if (c.following) send(c, { t: 'err', data: buf.toString('base64') });
  });
  let exited = false;
  /* Why the system could not start the program, from its 'error'; null for one that started. */
  let startError = null;
  const exitLine = () => ({ t: 'exit', code: exit.code, signal: exit.signal, ...(exit.error ? { error: exit.error } : {}) });
  const onExit = (code, signal) => {
    if (exited) return;
    exited = true;
    exit = { code: code === null || code === undefined ? null : code, signal: signal || null, size, at: Date.now(), stderr: stderrTail, ...(startError ? { error: startError } : {}) };
    try { fs.writeFileSync(path.join(dir, 'exit.json'), JSON.stringify(exit), { mode: 0o600 }); } catch (_) { /* kept in memory */ }
    for (const c of conns) if (c.following) send(c, exitLine());
    setTimeout(() => finish(false), KEEP_MS).unref();
    leaveIfStopped();
  };
  /* A stopped program's runner leaves once the program has exited and no host is connected to release it. */
  function leaveIfStopped() {
    if (!stopping || !exited || released || [...conns].some((c) => c.authed)) return;
    released = true;
    finish(true);
  }
  /* 'close' comes after the output has been read to its end; a command the program left running can keep its output
     open, so 'exit' is taken a little later when 'close' does not come. */
  child.on('close', onExit);
  child.on('exit', (code, signal) => { setTimeout(() => onExit(code, signal), 2000).unref(); });
  child.on('error', (e) => {
    stderrTail = `${stderrTail}${e.message}\n`.slice(-STDERR_TAIL);
    if (!exited) startError = { message: String(e.message || e), code: e.code || null, errno: e.errno ?? null, syscall: e.syscall || null, path: e.path || null };
    onExit(null, null);
  });

  const group = (sig) => {
    if (exited || !child.pid) return;
    if (process.platform === 'win32') {
      if (sig === 'SIGKILL' || sig === 'SIGTERM') childProcess.execFile('taskkill', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true }, () => {});
      else { try { child.kill(sig); } catch (_) { /* gone */ } }
      return;
    }
    try { process.kill(-child.pid, sig); } catch (_) { try { child.kill(sig); } catch (__) { /* gone */ } }
  };
  function stop(graceMs) {
    stopping = true;
    try { child.stdin.end(); } catch (_) { /* closed */ }
    setTimeout(() => {
      if (exited) return;
      group('SIGTERM');
      setTimeout(() => { if (!exited) group('SIGKILL'); }, 5000).unref();
    }, Math.max(0, Number(graceMs) || 0)).unref();
  }

  /* The output kept from byte `from` on goes to `c` a CHUNK at a time, the next once `c` has taken the one before, so
     that each host a runner holding several programs sends their output to gets it side by side, and no more than a
     chunk waits for any of them here; then `c` follows the output as it comes. What the program writes meanwhile is in
     the segments and is sent in turn, and a segment removed meanwhile is a gap. Reaching the end of the output and
     following from there happen at once, so that nothing comes between. */
  function follow(c, from) {
    if (early) {
      for (const part of early) send(c, { t: 'err', data: part.toString('base64') });
      early = null;
    }
    const run = ++c.follows;
    let at = Math.max(0, Number(from) || 0);
    const step = () => {
      for (;;) {
        if (c.destroyed || finished || c.follows !== run) return;
        const kept = segments();
        const oldest = kept.length ? kept[0] : size;
        if (at < oldest) { send(c, { t: 'gap', from: oldest }); at = oldest; }
        if (at >= size) {
          c.following = true;
          if (exit) send(c, exitLine());
          return;
        }
        let i = kept.length - 1;
        while (i > 0 && kept[i] > at) i -= 1;
        const start = kept[i];
        const end = i + 1 < kept.length ? kept[i + 1] : size;
        const n = Math.min(CHUNK, end - at);
        const buf = Buffer.alloc(n);
        let got = 0;
        let fd = null;
        try {
          fd = fs.openSync(path.join(dir, `out-${start}.log`), 'r');
          got = fs.readSync(fd, buf, 0, n, at - start);
        } catch (e) {
          if (e && e.code === 'ENOENT') continue;
          throw e;
        } finally { if (fd !== null) fs.closeSync(fd); }
        sendOut(c, at, buf.subarray(0, got));
        at += n;
        if (c.writableNeedDrain) {
          const resume = () => { c.off('drain', resume); c.off('close', resume); guarded(go)(); };
          c.on('drain', resume);
          c.on('close', resume);
          return;
        }
      }
    };
    /* Output that cannot be read back stops the program (guarded); `c` is then told that what it was not sent is not
       kept and follows from the end all the same, so that the program's exit still reaches it and its host releases
       the runner. */
    const go = () => {
      try { step(); } catch (e) {
        if (!c.destroyed && !finished && c.follows === run) {
          send(c, { t: 'gap', from: size });
          c.following = true;
          if (exit) send(c, exitLine());
        }
        throw e;
      }
    };
    go();
  }

  function finish(removeDir) {
    if (finished) return;
    finished = true;
    for (const c of conns) { try { c.destroy(); } catch (_) { /* gone */ } }
    try { server.close(); } catch (_) { /* closed */ }
    if (segFd !== null) { try { fs.closeSync(segFd); } catch (_) { /* closed */ } }
    if (process.platform !== 'win32') { try { fs.unlinkSync(socket); } catch (_) { /* gone */ } }
    if (removeDir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* left for the host */ } }
    held.delete(self);
    if (!held.size) process.exit(0);
  }

  /* `carry`: another program in this process, in a folder beside this one. */
  function carry(c, msg) {
    const other = String(msg.dir || '');
    const answer = (more) => send(c, { t: 'carried', dir: other, ...more });
    if (!other || path.dirname(path.resolve(other)) !== path.dirname(path.resolve(dir)) || path.resolve(other) === path.resolve(dir)) { answer({ ok: false, refused: true }); return; }
    if (held.size >= CARRY_MAX || finished) { answer({ ok: false, refused: true }); return; }
    try {
      run(other, String(msg.spec || ''), msg.env && typeof msg.env === 'object' ? msg.env : process.env);
      answer({ ok: true });
    } catch (e) {
      try { fs.writeFileSync(path.join(other, 'exit.json'), JSON.stringify({ code: null, signal: null, size: 0, at: Date.now(), stderr: String((e && e.stack) || e) })); } catch (_) { /* nowhere */ }
      answer({ ok: false, error: String((e && e.message) || e) });
    }
  }

  function onLine(c, msg) {
    if (!c.authed) {
      const want = crypto.createHmac('sha256', key).update(c.nonce).digest('hex');
      const given = String(msg.proof || '');
      if (msg.t !== 'auth' || given.length !== want.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want))) { c.destroy(); return; }
      c.authed = true;
      send(c, { t: 'ready', pid: child.pid || 0, size, exit });
      return;
    }
    if (msg.t === 'follow') { c.frames = msg.frames === true; follow(c, msg.from); }
    else if (msg.t === 'carry') carry(c, msg);
    else if (msg.t === 'write') { if (!exited) { try { child.stdin.write(Buffer.from(String(msg.data || ''), 'base64')); } catch (_) { /* closed */ } } }
    else if (msg.t === 'end') { try { child.stdin.end(); } catch (_) { /* closed */ } }
    else if (msg.t === 'signal') group(String(msg.name || 'SIGTERM'));
    else if (msg.t === 'stop') stop(msg.graceMs);
    else if (msg.t === 'status') send(c, { t: 'status', pid: child.pid || 0, size, exit });
    else if (msg.t === 'release' && exited && !released) { released = true; finish(true); }
  }

  if (process.platform !== 'win32') { try { fs.unlinkSync(socket); } catch (_) { /* none left */ } }
  const server = net.createServer((c) => {
    c.nonce = crypto.randomBytes(16).toString('hex');
    c.authed = false;
    c.following = false;
    c.follows = 0;
    conns.add(c);
    let buf = '';
    c.setEncoding('utf8');
    c.on('data', (d) => {
      buf += d;
      if (buf.length > MAX_LINE) { c.destroy(); return; }
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        let msg;
        try { msg = JSON.parse(line); } catch (_) { c.destroy(); return; }
        if (msg && typeof msg === 'object') guarded(onLine)(c, msg);
      }
    });
    c.on('error', () => {});
    c.on('close', () => { conns.delete(c); leaveIfStopped(); });
    send(c, { t: 'hello', protocol: RUNNER_PROTOCOL, id: spec.id, nonce: c.nonce, carries: CARRY_MAX, frames: 1 });
  });
  server.on('error', () => { stop(0); });
  server.listen(socket, () => { if (process.platform !== 'win32') { try { fs.chmodSync(socket, 0o600); } catch (_) { /* the folder is 0700 */ } } });
  held.add(self);
  if (!signalsHooked) {
    signalsHooked = true;
    process.on('SIGHUP', () => {});
    /* A runner asked to stop stops every program it holds. */
    process.on('SIGTERM', () => { for (const h of [...held]) h.stop(0); });
  }
}

if (require.main === module) {
  try { run(process.argv[2], process.argv[3]); } catch (e) {
    try { fs.writeFileSync(path.join(process.argv[2], 'exit.json'), JSON.stringify({ code: null, signal: null, size: 0, at: Date.now(), stderr: String((e && e.stack) || e) })); } catch (_) { /* nowhere */ }
    process.exit(1);
  }
}

module.exports = { RUNNER_PROTOCOL, CARRY_MAX, SEGMENTS_KEPT, SEGMENTS_MAX, segmentsKept, socketOf, run };
