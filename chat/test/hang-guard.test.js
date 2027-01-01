// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The chat tests' guards against waits that never end (hang-guard.js): within() ends an await that never settles with
   an error naming it, and then the test file that would otherwise never end, and watch() ends a process whose main
   thread is stuck in a synchronous call, saying what it and the other threads are in, leaves a process whose main thread
   runs alone, and leaves one whose watching thread cannot be made, or fails, to go on without it. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { within, WAIT_MS, LINGER_MS, WATCH_MS } = require('./hang-guard');

const GUARD = path.join(__dirname, 'hang-guard.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-hang-guard-'));

/* Ends a process and every process it started: on POSIX its process group (run() makes each child the leader of one),
   on Windows its tree with taskkill. Killing the child alone would leave what it started (the test file a node --test
   runs) running on without a parent. */
function endTree(child) {
  if (process.platform === 'win32') cp.spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  else try { process.kill(-child.pid, 'SIGKILL'); } catch (_) { /* already gone */ }
}

/* Whether a process with this pid still runs, within `ms`: a process just killed can stay a moment until it is reaped. */
async function stillRuns(pid, ms = 10000) {
  const until = Date.now() + ms;
  for (;;) {
    try { process.kill(pid, 0); } catch (e) { if (e.code === 'ESRCH') return false; }
    if (Date.now() >= until) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
}

/* Runs node with `args` in the scratch folder, it and what it started ended once it has run `ms`:
   { code, signal, out, ms, stopped }. */
function run(args, { ms, env = {} }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    /* Without NODE_TEST_CONTEXT, which this test process has and which would have a node --test under it run nothing. */
    const all = { ...process.env, ...env };
    delete all.NODE_TEST_CONTEXT;
    const child = cp.spawn(process.execPath, args, { cwd: dir, env: all, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    let stopped = false;
    const timer = setTimeout(() => { stopped = true; endTree(child); }, ms);
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out, ms: Date.now() - t0, stopped }); });
  });
}

/* A process the guard ended: SIGKILL on POSIX; Windows has no signals, and a process ending itself there with
   process.kill(pid, 'SIGKILL') is terminated with exit status 1, which its parent reads with no signal. */
function assertEndedByGuard(r) {
  if (process.platform === 'win32') {
    assert.strictEqual(r.signal, null, r.out);
    assert.ok(r.code !== null && r.code !== 0, `ended with status ${r.code}: ${r.out}`);
  } else {
    assert.strictEqual(r.signal, 'SIGKILL', r.out);
  }
}

test('within() gives the value of a wait that ends in time, passes on its error, and ends one that never settles with an error naming it', async () => {
  assert.strictEqual(await within(Promise.resolve(7), 1000, 'a quick wait'), 7);
  await assert.rejects(within(Promise.reject(new Error('its own error')), 1000, 'a failing wait'), /its own error/);
  const t0 = Date.now();
  await assert.rejects(within(new Promise(() => {}), 300, 'a promise nothing settles'), (e) => {
    assert.strictEqual(e.message, 'a promise nothing settles: still waiting after 0.3 s');
    return true;
  });
  assert.ok(Date.now() - t0 < 3000, `it ended in ${Date.now() - t0} ms`);
  assert.ok(WAIT_MS >= 60000 && LINGER_MS >= WAIT_MS && WATCH_MS > WAIT_MS, 'the limits leave a slow machine room, and the watch comes after a wait\'s limit');
});

test('a test file awaiting a promise nothing settles, while a timer keeps its process alive, fails in its time limit naming the wait, and ends; without the limit it never ends', async () => {
  const body = (guarded) => `const test = require('node:test');
const { within } = require(${JSON.stringify(GUARD)});
test('waits for an answer that never comes', async () => {
  require('fs').writeFileSync(${JSON.stringify(path.join(dir, guarded ? 'guarded.pid' : 'unguarded.pid'))}, String(process.pid));
  setInterval(() => {}, 1000);
  const never = new Promise(() => {});
  await ${guarded ? "within(never, 1500, 'the stand-in answer')" : 'never'};
  process.exit(0);
});
`;
  fs.writeFileSync(path.join(dir, 'guarded.test.js'), body(true));
  fs.writeFileSync(path.join(dir, 'unguarded.test.js'), body(false));
  const guarded = await run(['--test', '--test-reporter=tap', 'guarded.test.js'], { ms: 60000, env: { AT_TEST_LINGER_MS: '1000' } });
  assert.strictEqual(guarded.stopped, false, `the guarded file ended by itself: ${guarded.out}`);
  assert.strictEqual(guarded.code, 1, guarded.out);
  assert.match(guarded.out, /not ok 1 - waits for an answer that never comes/);
  assert.match(guarded.out, /the stand-in answer: still waiting after 1.5 s/, 'the error names what was waited for');
  assert.match(guarded.out, /hang-guard: a wait in this test file ran out of time 1 s ago and the process still runs, kept alive by [^\n]*Timeout/, 'then the timer that keeps it alive is named and the file ends');
  assert.ok(guarded.ms < 30000, `in ${guarded.ms} ms`);
  assert.strictEqual(await stillRuns(Number(fs.readFileSync(path.join(dir, 'guarded.pid'), 'utf8'))), false, 'its test file ended too');
  const unguarded = await run(['--test', '--test-reporter=tap', 'unguarded.test.js'], { ms: 5000 });
  assert.strictEqual(unguarded.stopped, true, `without the limit the file runs on until it is stopped: ${unguarded.out}`);
  assert.doesNotMatch(unguarded.out, /not ok 1 - waits/, 'and says nothing of the test');
  const left = Number(fs.readFileSync(path.join(dir, 'unguarded.pid'), 'utf8'));
  assert.strictEqual(await stillRuns(left), false, `the test file the stopped node --test ran (pid ${left}) is ended with it`);
});

test('watch() ends a process whose main thread is stuck in a synchronous wait, and says what it and the other threads are in; one whose main thread runs is left alone', async () => {
  fs.writeFileSync(path.join(dir, 'stuck.js'), `require(${JSON.stringify(GUARD)}).watch();
setTimeout(() => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); }, 200);
`);
  fs.writeFileSync(path.join(dir, 'busy.js'), `require(${JSON.stringify(GUARD)}).watch();
let n = 0;
const t = setInterval(() => { if (++n === 8) { clearInterval(t); console.log('done'); } }, 500);
`);
  const env = { AT_TEST_WATCH_MS: '2000' };
  const stuck = await run(['stuck.js'], { ms: 60000, env });
  assert.strictEqual(stuck.stopped, false, `the stuck process was ended by its guard: ${stuck.out}`);
  assertEndedByGuard(stuck);
  assert.match(stuck.out, /hang-guard: the main thread of test process \d+ has not run for \d+ s, so it is stuck in a synchronous call: /);
  if (process.platform === 'linux') {
    assert.match(stuck.out, /stuck in a synchronous call: futex/, 'Linux names the call: Atomics.wait waits in futex');
    assert.match(stuck.out, /; its other threads: [^\n]*\S+ in \S+ \(state [A-Z]\)/, 'and what the other threads are in, the guard\'s own among them');
  }
  assert.ok(stuck.ms < 30000, `in ${stuck.ms} ms`);
  const busy = await run(['busy.js'], { ms: 60000, env });
  assert.deepStrictEqual([busy.code, busy.signal, busy.out.trim()], [0, null, 'done'], 'four seconds of timers, twice the watch, and no word from the guard');
});

test('watch() in a process whose watching thread cannot be made, or fails once made, leaves the process to go on without it and says so', async () => {
  /* new Worker() throws ERR_WORKER_INIT_FAILED when node cannot make the thread; a thread made can fail later. */
  const stand = (kind) => `const wt = require('worker_threads');
const { EventEmitter } = require('events');
const failure = (code) => Object.assign(new Error('the stand-in thread failed'), { code });
wt.Worker = ${kind === 'unmade' ? "class { constructor() { throw failure('ERR_WORKER_INIT_FAILED'); } }"
    : "class extends EventEmitter { constructor() { super(); setImmediate(() => this.emit('error', failure('ERR_WORKER_OUT_OF_MEMORY'))); } unref() {} }"};
require(${JSON.stringify(GUARD)}).watch();
setTimeout(() => console.log('ran on'), 300);
`;
  fs.writeFileSync(path.join(dir, 'unmade.js'), stand('unmade'));
  fs.writeFileSync(path.join(dir, 'failing.js'), stand('failing'));
  for (const [file, code] of [['unmade.js', 'ERR_WORKER_INIT_FAILED'], ['failing.js', 'ERR_WORKER_OUT_OF_MEMORY']]) {
    const r = await run([file], { ms: 30000 });
    assert.deepStrictEqual([r.code, r.signal, r.stopped, /^ran on$/m.test(r.out)], [0, null, false, true], `${file}: the process runs on and ends by itself: ${r.out}`);
    assert.match(r.out, new RegExp(`hang-guard: the thread that watches this process's main thread failed \\(${code}\\): the stand-in thread failed; the tests go on without it\\.`), `${file}: and says the guard stopped`);
  }
});
