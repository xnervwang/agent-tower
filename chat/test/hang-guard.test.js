// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The chat tests' guards against waits that never end (hang-guard.js): within() ends an await that never settles with
   an error naming it, and then the test file that would otherwise never end, and watch() ends a process whose main
   thread is stuck in a synchronous call, saying what it is stuck in, and leaves a process whose main thread runs alone. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { within, WAIT_MS, LINGER_MS, WATCH_MS } = require('./hang-guard');

const GUARD = path.join(__dirname, 'hang-guard.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-hang-guard-'));

/* Runs node with `args` in the scratch folder, stopped with SIGKILL once it has run `ms`: { code, signal, out, ms, stopped }. */
function run(args, { ms, env = {} }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    /* Without NODE_TEST_CONTEXT, which this test process has and which would have a node --test under it run nothing. */
    const all = { ...process.env, ...env };
    delete all.NODE_TEST_CONTEXT;
    const child = cp.spawn(process.execPath, args, { cwd: dir, env: all, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    let stopped = false;
    const timer = setTimeout(() => { stopped = true; child.kill('SIGKILL'); }, ms);
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out, ms: Date.now() - t0, stopped }); });
  });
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
  const unguarded = await run(['--test', '--test-reporter=tap', 'unguarded.test.js'], { ms: 5000 });
  assert.strictEqual(unguarded.stopped, true, `without the limit the file runs on until it is stopped: ${unguarded.out}`);
  assert.doesNotMatch(unguarded.out, /not ok 1 - waits/, 'and says nothing of the test');
});

test('watch() ends a process whose main thread is stuck in a synchronous wait, and says what it is stuck in; one whose main thread runs is left alone', async () => {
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
  assert.strictEqual(stuck.signal, 'SIGKILL', stuck.out);
  assert.match(stuck.out, /hang-guard: the main thread of test process \d+ has not run for \d+ s, so it is stuck in a synchronous call: /);
  if (process.platform === 'linux') assert.match(stuck.out, /stuck in a synchronous call: futex/, 'Linux names the call: Atomics.wait waits in futex');
  assert.ok(stuck.ms < 30000, `in ${stuck.ms} ms`);
  const busy = await run(['busy.js'], { ms: 60000, env });
  assert.deepStrictEqual([busy.code, busy.signal, busy.out.trim()], [0, null, 'done'], 'four seconds of timers, twice the watch, and no word from the guard');
});
