// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat's reads of other processes' command lines and environments (src/opencode/elsewhere.js, src/host/detached.js,
 * src/host/agent-stop.js), against a fake /proc: only this user's processes are read, and a read that never returns
 * holds its caller up no longer than the reader's time limit (src/proc-scan.js), while the caller's thread goes on.
 *
 * A read that never returns is a command line or environment that is a FIFO no one writes: opening it for reading
 * waits for a writer. Such a scan runs in a process of its own here (alone()), which ends within a few seconds when the
 * scan returns as it should, and is killed when it does not: a scan on the caller's thread would hold this file up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { linuxProcesses } = require('../../src/opencode/elsewhere');
const detached = require('../../src/host/detached');
const agentStop = require('../../src/host/agent-stop');
const { fakePid } = require('../../../test/lib/fake-pids');

const POSIX = { skip: process.platform === 'win32' && 'a fake /proc needs POSIX symbolic links and FIFOs; the readers run on Linux only' };
const SESSION = 'ses_d83710000ffeFakeSession077';
const UID = typeof process.geteuid === 'function' ? process.geteuid() : 0;
const OTHER = UID + 4242;
const ROOT = path.join(__dirname, '..', '..', '..');
const ELSEWHERE = path.join(ROOT, 'chat', 'src', 'opencode', 'elsewhere.js');
const DETACHED = path.join(ROOT, 'chat', 'src', 'host', 'detached.js');
const AGENT_STOP = path.join(ROOT, 'chat', 'src', 'host', 'agent-stop.js');
const PROC_SCAN = path.join(ROOT, 'src', 'proc-scan.js');

const OC = fakePid(1);
const THEIRS = fakePid(2);
const SHELL = fakePid(3);
const STUCK = fakePid(4);

/* A folder standing in for /proc: each process with its parent, start, environment, command line and folder; one
   whose `fifo` names 'cmdline' or 'environ' has that file as a FIFO. */
function fakeProc(dir, procs) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'stat'), 'cpu  1 2 3\nbtime 1795590000\nprocesses 9\n');
  for (const p of procs) {
    const d = path.join(dir, String(p.pid));
    fs.mkdirSync(path.join(d, 'fd'), { recursive: true });
    if (p.cwd) fs.symlinkSync(p.cwd, path.join(d, 'cwd'));
    fs.writeFileSync(path.join(d, 'stat'), `${p.pid} (x) S ${p.ppid || 1} ${p.pid} ${p.pid} 0 -1 4194560 0 0 0 0 0 0 0 0 20 0 1 0 ${p.start || 100} 0 0`);
    for (const [f, text] of [['environ', `${(p.env || []).join('\0')}\0`], ['cmdline', `${p.cmd.join('\0')}\0`]]) {
      if (p.fifo === f) childProcess.execFileSync('mkfifo', [path.join(d, f)]);
      else fs.writeFileSync(path.join(d, f), text);
    }
  }
  return dir;
}
const tmpDir = (t, name) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `agent-tower-${name}-`));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
/* The files under `proc` that fs.readFileSync reads while fn() runs. */
function readsDuring(proc, fn) {
  const read = fs.readFileSync;
  const seen = [];
  fs.readFileSync = function spy(file, ...rest) { if (String(file).startsWith(proc)) seen.push(path.relative(proc, String(file))); return read.call(this, file, ...rest); };
  try { return { value: fn(), seen }; } finally { fs.readFileSync = read; }
}
/* Whose /proc folder each is: OTHER's for THEIRS, this user's for the rest. */
const ownerOf = (dir) => (path.basename(dir) === String(THEIRS) ? OTHER : UID);

/* Runs `code` in a process of its own with `args`, killing it after `limitMs`: { ended, out } with what it printed as
   JSON, or ended false when it had to be killed. */
function alone(t, code, args, limitMs = 8000) {
  const file = path.join(tmpDir(t, 'proc-reads-js'), 'run.js');
  fs.writeFileSync(file, code);
  const r = childProcess.spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', timeout: limitMs, killSignal: 'SIGKILL' });
  let out = null;
  try { out = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch (_) { out = null; }
  return { ended: r.status === 0 && !!out, out, said: String(r.stderr || '').slice(0, 2000) };
}
/* The prologue of a script for alone(): `runner` a reader with a time limit of 300 ms, or null where src/proc-scan.js
   is missing; `beats` counts the main thread's 20 ms timer. */
const PROLOGUE = `
let runner = null;
try { runner = require(${JSON.stringify(PROC_SCAN)}).createRunner({ timeoutMs: 300 }); } catch (_) { runner = null; }
let beats = 0;
const beat = setInterval(() => { beats++; }, 20);
`;

test('the OpenCode processes: no command line of another user\'s process is read', POSIX, (t) => {
  const proc = fakeProc(tmpDir(t, 'proc-reads'), [
    { pid: OC, cmd: ['/opt/opencode', 'run', 'hi'], cwd: '/w/p' },
    { pid: THEIRS, cmd: ['/opt/opencode'], cwd: '/w/q' },
  ]);
  const { value, seen } = readsDuring(proc, () => linuxProcesses(proc, fs, { uid: UID, ownerOf }));
  assert.deepEqual(value.map((p) => p.pid), [OC]);
  assert.ok(!seen.includes(path.join(String(THEIRS), 'cmdline')), `read: ${seen.join(', ')}`);
});

test('a conversation\'s detached commands: no environment or command line of another user\'s process is read', POSIX, (t) => {
  const env = [`OPENCODE_SESSION_ID=${SESSION}`];
  const proc = fakeProc(tmpDir(t, 'proc-reads'), [
    { pid: SHELL, start: 90, env, cmd: ['sleep', '600'] },
    { pid: THEIRS, start: 91, env, cmd: ['sleep', '601'] },
  ]);
  const { value, seen } = readsDuring(proc, () => detached.scanSessions({ proc, self: fakePid(99), uid: UID, ownerOf }));
  assert.deepEqual(((value.get(SESSION) || {}).detached || []).map((d) => d.pid), [SHELL]);
  assert.deepEqual(seen.filter((f) => f.startsWith(String(THEIRS))).filter((f) => !f.endsWith('stat')), [], 'only its stat line');
});

test('stopping a detached command: another user\'s process under it is not read, and is not signalled', POSIX, (t) => {
  const env = [`OPENCODE_SESSION_ID=${SESSION}`];
  const proc = fakeProc(tmpDir(t, 'proc-reads'), [
    { pid: SHELL, start: 90, env, cmd: ['sleep', '600'] },
    { pid: THEIRS, ppid: SHELL, start: 91, env, cmd: ['sleep', '601'] },
  ]);
  const { value, seen } = readsDuring(proc, () => agentStop.ownedTree({ pid: SHELL, sessionId: SESSION, proc, uid: UID, ownerOf }));
  assert.deepEqual(value.map((x) => x.pid), [SHELL]);
  assert.ok(!seen.includes(path.join(String(THEIRS), 'environ')), `read: ${seen.join(', ')}`);
});

test('the OpenCode processes: a command line that never reads ends the scan at the time limit with the last reading, and the main thread goes on', POSIX, (t) => {
  const base = tmpDir(t, 'proc-reads');
  const r = alone(t, `${PROLOGUE}
const fs = require('fs');
const { createElsewhere } = require(${JSON.stringify(ELSEWHERE)});
const [good, stuck] = process.argv.slice(2);
let proc = good;
const e = createElsewhere({ platform: 'linux', get proc() { return proc; }, fs, home: '/w', runner, stateDir: async () => '', active: async () => new Set(),
  memory: { get: () => ({}), set() {} }, ours: () => false });
(async () => {
  const first = await e.scan();
  proc = stuck;
  const t0 = Date.now();
  const second = await e.scan();
  const ms = Date.now() - t0;
  clearInterval(beat);
  console.log(JSON.stringify({ first: first.procs.map((p) => p.pid), second: second.procs.map((p) => p.pid), ms, beats }));
})();
`, [
    fakeProc(path.join(base, 'good'), [{ pid: OC, cmd: ['/opt/opencode', 'run', 'hi'], cwd: '/w/p' }]),
    fakeProc(path.join(base, 'stuck'), [{ pid: OC, cmd: ['/opt/opencode', 'run', 'hi'], cwd: '/w/p' }, { pid: STUCK, cmd: [], fifo: 'cmdline' }]),
  ]);
  assert.ok(r.ended, `the scan did not return: ${r.said}`);
  assert.deepEqual([r.out.first, r.out.second], [[OC], [OC]], 'the reading that did not finish keeps the last one');
  assert.ok(r.out.ms < 3000, `it returned after ${r.out.ms} ms`);
  assert.ok(r.out.beats >= 5, `the main thread's timer ran ${r.out.beats} times while it waited`);
});

test('a conversation\'s detached commands: an environment that never reads ends the scan at the time limit, and the main thread goes on', POSIX, (t) => {
  const env = [`OPENCODE_SESSION_ID=${SESSION}`];
  const r = alone(t, `${PROLOGUE}
const detached = require(${JSON.stringify(DETACHED)});
const [proc, session] = process.argv.slice(2);
const scanner = detached.createScanner({ runner, keepMs: 0 });
(async () => {
  const t0 = Date.now();
  const found = await scanner.of(session, { proc, rootPid: 0 });
  const ms = Date.now() - t0;
  clearInterval(beat);
  console.log(JSON.stringify({ detached: found.detached.map((d) => d.pid), ms, beats }));
})();
`, [fakeProc(tmpDir(t, 'proc-reads'), [{ pid: SHELL, start: 90, env, cmd: ['sleep', '600'] }, { pid: STUCK, start: 91, cmd: ['sleep', '1'], fifo: 'environ' }]), SESSION]);
  assert.ok(r.ended, `the scan did not return: ${r.said}`);
  assert.deepEqual(r.out.detached, [], 'a reading that did not finish, with none before it, finds none');
  assert.ok(r.out.ms < 3000, `it returned after ${r.out.ms} ms`);
  assert.ok(r.out.beats >= 5, `the main thread's timer ran ${r.out.beats} times while it waited`);
});

test('stopping a detached command whose environment never reads stops nothing, says why, and returns at the time limit', POSIX, (t) => {
  const r = alone(t, `${PROLOGUE}
const { stopProcess } = require(${JSON.stringify(AGENT_STOP)});
const [proc, session, pid] = process.argv.slice(2);
const signalled = [];
(async () => {
  const t0 = Date.now();
  const res = await stopProcess({ pid: Number(pid), sessionId: session, proc, runner, kill: (p, sig) => signalled.push([p, sig]), graceMs: 0 });
  const ms = Date.now() - t0;
  clearInterval(beat);
  console.log(JSON.stringify({ ok: res.ok, said: res.said, signalled, ms, beats }));
})();
`, [fakeProc(tmpDir(t, 'proc-reads'), [{ pid: STUCK, start: 91, cmd: ['sleep', '1'], fifo: 'environ' }]), SESSION, String(STUCK)]);
  assert.ok(r.ended, `the stop did not return: ${r.said}`);
  assert.deepEqual([r.out.ok, r.out.signalled], [false, []]);
  assert.match(r.out.said, /could not be read in time/);
  assert.ok(r.out.ms < 3000, `it returned after ${r.out.ms} ms`);
  assert.ok(r.out.beats >= 5, `the main thread's timer ran ${r.out.beats} times while it waited`);
});
