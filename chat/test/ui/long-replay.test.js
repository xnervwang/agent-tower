// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a long conversation: the page makes the rows of a reset a slice at a time (media/chat.js makeRows, with the
 * page helpers inSlices and messageGate), each slice within the frame budget, so that between slices the page takes
 * the user's clicks and keys; the extension's messages that come meanwhile wait and are taken in their order after the
 * reset, so that a message sent while the rows are made, and the updates it brings, are not lost; and the rows come out
 * in the order a reset made at once gives.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const nodeVm = require('vm');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

/* The source of the page's function that starts with `head`, up to its closing brace at the same indent. */
function fnSource(head) {
  const from = PAGE.indexOf(`  ${head}`);
  assert.ok(from > 0, `chat.js has ${head}`);
  const to = PAGE.indexOf('\n  }\n', from);
  return PAGE.slice(from, to + 4);
}

/* The page's makeRows over stand-ins: a fake clock that each upsert moves on by `cost` ms, a gate of the page's own
   kind whose taken messages are recorded, and the tasks makeRows leaves for later kept to be run by the test. */
function pageRows({ cost = 0.1 } = {}) {
  let clock = 0;
  const made = [];
  const taken = [];
  const tasks = [];
  const env = {
    P,
    SLICE_MS: 25,
    performance: { now: () => clock },
    nextTask: (fn) => tasks.push(fn),
  };
  const make = nodeVm.runInNewContext(`(function (env) {
    let makingRows = false;
    let resetting = false;
    const { P, SLICE_MS, performance, nextTask } = env;
    const upsert = (item) => env.upsert(item, resetting);
    const gate = P.messageGate((m) => env.take(m), (err) => { throw err; });
    ${fnSource('function makeRows(items, done) {')}
    return { makeRows, gate, making: () => makingRows };
  })`)(env);
  env.upsert = (item, resetting) => {
    assert.equal(resetting, true, 'an item is made as a reset\'s');
    if (item.boom) throw new Error('could not make it');
    made.push({ item, at: clock });
    clock += cost;
  };
  env.take = (m) => taken.push(m);
  const runTasks = () => {
    let n = 0;
    while (tasks.length) { tasks.shift()(); n++; }
    return n;
  };
  return { ...make, made, taken, tasks, runTasks, clock: () => clock, advance: (ms) => { clock += ms; } };
}

test('inSlices runs a list that fits the budget at once, and a long one a slice at a time, in order', () => {
  let t = 0;
  const seen = [];
  let done = 0;
  const later = [];
  const all = P.inSlices([1, 2, 3], (x) => { seen.push(x); t += 1; }, { budget: 25, now: () => t, later: (fn) => later.push(fn), done: () => { done++; } });
  assert.equal(all, true);
  assert.deepEqual(seen, [1, 2, 3]);
  assert.equal(done, 1);
  assert.equal(later.length, 0);

  const list = Array.from({ length: 100 }, (_, i) => i);
  const slices = [];
  let slice = [];
  seen.length = 0;
  done = 0;
  const first = P.inSlices(list, (x) => { seen.push(x); slice.push(t); t += 10; }, { budget: 25, now: () => t, later: (fn) => later.push(fn), done: () => { done++; } });
  assert.equal(first, false, 'a long list is not done at once');
  while (later.length) { slices.push(slice); slice = []; later.shift()(); }
  slices.push(slice);
  assert.deepEqual(seen, list, 'every item, once, in its order');
  assert.equal(done, 1, 'done once, after the last');
  for (const s of slices) assert.ok(s.length >= 1 && s[s.length - 1] - s[0] < 25, `each slice starts its last item within the budget: ${s}`);

  /* An item that alone takes longer than the budget is still one slice's. */
  seen.length = 0;
  done = 0;
  P.inSlices(['a', 'b'], (x) => { seen.push(x); t += 100; }, { budget: 25, now: () => t, later: (fn) => later.push(fn), done: () => { done++; } });
  assert.deepEqual(seen, ['a']);
  later.shift()();
  assert.deepEqual(seen, ['a', 'b']);
  assert.equal(done, 1);
  P.inSlices([], () => assert.fail('no item'), { budget: 25, now: () => t, later: () => assert.fail('nothing later'), done: () => { done++; } });
  assert.equal(done, 2, 'an empty list is done at once');
});

test('messageGate takes a message at once, holds the ones put during a hold and takes them in order when it ends', () => {
  const taken = [];
  const failed = [];
  let gate = null;
  let release = null;
  gate = P.messageGate((m) => {
    taken.push(m.n);
    if (m.hold) release = gate.hold();
    if (m.boom) throw new Error('boom');
  }, (err) => failed.push(err.message));
  gate.put({ n: 1 });
  assert.deepEqual(taken, [1]);
  gate.put({ n: 2, hold: true });
  assert.equal(gate.holding, true);
  gate.put({ n: 3 });
  gate.put({ n: 4, hold: true });
  gate.put({ n: 5, boom: true });
  gate.put({ n: 6 });
  assert.deepEqual(taken, [1, 2], 'what comes during a hold waits');
  assert.equal(gate.waiting, 4);
  const first = release;
  first();
  assert.deepEqual(taken, [1, 2, 3, 4], 'taken in order until one holds again');
  first();
  assert.deepEqual(taken, [1, 2, 3, 4], 'the first hold ended once only');
  release();
  assert.deepEqual(taken, [1, 2, 3, 4, 5, 6], 'the rest once the second hold ends, past one that throws');
  assert.deepEqual(failed, ['boom']);
  assert.equal(gate.holding, false);
});

test('the page makes a long reset\'s rows a slice at a time, each within the frame budget, leaving the page between them', () => {
  const page = pageRows({ cost: 0.1 });
  const items = Array.from({ length: 4000 }, (_, i) => ({ id: `i${i + 1}` }));
  let finished = 0;
  page.makeRows(items, () => { finished++; assert.equal(page.making(), false, 'the staged rows may go into the log in done'); });
  assert.ok(page.made.length > 0 && page.made.length < items.length, `the first slice makes some rows and leaves the rest: ${page.made.length}`);
  assert.equal(finished, 0);
  assert.equal(page.making(), true);
  assert.equal(page.tasks.length, 1, 'the next slice waits for a task of its own');
  /* Each slice is a task: in between, the page is the user's. */
  const counts = [page.made.length];
  while (page.tasks.length) {
    const before = page.made.length;
    page.tasks.shift()();
    counts.push(page.made.length - before);
  }
  assert.equal(finished, 1);
  assert.equal(page.making(), false);
  assert.deepEqual(page.made.map((m) => m.item.id), items.map((i) => i.id), 'every row once, in the order of a reset made at once');
  assert.ok(counts.length > 10, `many slices: ${counts.length}`);
  for (const n of counts) assert.ok(n * 0.1 <= 25 + 0.1, `a slice takes no more than the 25 ms budget: ${n} rows`);
});

test('a short reset is made at once, as before, and its done runs in the same call', () => {
  const page = pageRows({ cost: 0.1 });
  let finished = 0;
  page.makeRows([{ id: 'i1' }, { id: 'i2' }], () => { finished++; });
  assert.equal(finished, 1);
  assert.equal(page.tasks.length, 0);
  assert.equal(page.gate.holding, false);
});

test('messages that come while a long reset\'s rows are made wait, and come after its done in their order', () => {
  const page = pageRows({ cost: 0.1 });
  const items = Array.from({ length: 2000 }, (_, i) => ({ id: `i${i + 1}` }));
  const order = [];
  page.makeRows(items, () => order.push('done'));
  /* The user sends a message between slices: the page posts it at once (the extension has the conversation), and
     the update that shows it comes back while the rows are still being made. */
  const posted = [];
  posted.push({ type: 'send', text: 'sent while the rows are made' });
  page.gate.put({ type: 'update', items: [{ id: 'i2001', kind: 'user', text: 'sent while the rows are made' }] });
  page.gate.put({ type: 'models' });
  assert.equal(page.taken.length, 0, 'they wait');
  assert.equal(posted.length, 1, 'the page\'s own message went out at once');
  page.tasks.shift()();
  assert.equal(page.taken.length, 0, 'they wait for the last slice');
  page.runTasks();
  page.taken.forEach((m) => order.push(m.type));
  assert.deepEqual(order, ['done', 'update', 'models'], 'after the reset, in the order they came, none lost');
  assert.equal(page.gate.holding, false);
});

test('a slice that throws ends the hold, so that the messages after the reset are still taken', () => {
  const page = pageRows({ cost: 0.1 });
  const items = Array.from({ length: 1000 }, (_, i) => ({ id: `i${i + 1}`, boom: i === 600 }));
  page.makeRows(items, () => assert.fail('a reset that broke off has no done'));
  page.gate.put({ type: 'update' });
  assert.ok(page.made.length < 600, 'the first slice ends before the row that throws');
  assert.throws(() => page.runTasks(), /could not make it/);
  assert.equal(page.making(), false);
  assert.equal(page.gate.holding, false);
  assert.deepEqual(page.taken.map((m) => m.type), ['update']);
});

test('chat.js makes a reset\'s rows with makeRows and takes the extension\'s messages through its gate', () => {
  const at = PAGE.indexOf("    if (m.type === 'reset') {");
  const end = PAGE.indexOf("    } else if (m.type === 'update') {", at);
  assert.ok(at > 0 && end > at, 'the reset branch is where the test looks for it');
  const branch = PAGE.slice(at, end);
  assert.doesNotMatch(branch, /for \(const item of m\.items \|\| \[\]\) upsert\(item\)/, 'no loop that makes every row in one go');
  assert.match(branch, /makeRows\(m\.items \|\| \[\], \(\) => \{\n\s*log\.replaceChildren\(\);/, 'the rows shown go only once the new ones are made');
  assert.ok(branch.indexOf('log.replaceChildren();') > branch.indexOf('makeRows('), 'the log is not emptied before the rows are made');
  for (const x of ['applyHead(m.head)', 'noteAsks();', 'holdRow(at, reading.offset)', 'showLatest();', 'scrollEnd();', 'drawnOnce = true;']) {
    assert.ok(branch.indexOf(x) > branch.indexOf('makeRows('), `${x} comes after the rows are made`);
  }
  assert.match(PAGE, /window\.addEventListener\('message', \(e\) => \{\n\s*const m = e\.data \|\| \{\};\n\s*const took = P\.viewTaken\(m\);\n\s*if \(took\) api\.postMessage\(took\);\n(?:\s*\/\*[^*]*\*\/\n)?\s*if \(m\.type === 'sendTaken'\) \{ sendTaken\(m\.id\); return; \}\n\s*if \(m\.type === 'draftNow'\) \{ draftNow\(\); return; \}\n\s*gate\.put\(m\);\n\s*\}\);\n\s*function takeMessage\(m\) \{/,
    'every message goes through the gate, but for the answer to a message sent from the box and the ask to save the draft now, which change no row');
  assert.match(fnSource('function showStaged(until, through) {'), /if \(!staged\.lastChild \|\| makingRows\) return false;/, 'no staged row goes in while the rows are made');
  assert.match(fnSource('function drawFrame() {'), /frame = 0;\n(\s*\/\*[^*]*\*\/\n)?\s*if \(makingRows\) return;/, 'nor does a frame draw them meanwhile');
  assert.match(fnSource('function makeRows(items, done) {'), /budget: SLICE_MS,/, 'a slice has the frame budget the staged rows have');
  assert.match(fnSource('function scheduleSide() {'), /requestAnimationFrame\(\(\) => \{ sideFrame = 0; if \(!makingRows\) renderSide\(\); \}\);/,
    'the side, which walks every row so far, is not drawn between the slices');
  assert.match(branch, /noteAsks\(\);\n(\s*\/\*[^*]*\*\/\n)?\s*scheduleSide\(\);/, 'and is drawn again once the last row is made');
});
