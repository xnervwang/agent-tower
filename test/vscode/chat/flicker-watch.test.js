// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * lib/flicker-watch.js judge(): the layout shifts it adds up are those a user sees. Left out are a shift under the
 * opening block or while the page is hidden, and one whose every source had no box in the frame before (a row the
 * browser skipped while out of sight, laid out as it comes into sight); a shift with a source that moved counts.
 * openingWatch(), in a stand-in page whose timers never fire, as a webview's page can have its timers held back while
 * it opens: it tells when the page shows the opening block and when it takes it away from the changes to the document,
 * a block put in and taken out again between two of them included, and stops reading the changes once the page has its
 * log and no block.
 * The words a step sends from the page's message box itself (sendFromBox()): the page keeps them in its box until its
 * panel says it took the message, which a frame or two can show, the box taller for them and then short again. The
 * watch keeps the frames the box holds them for, and judge() leaves out what moves there in the box's part of the page
 * alone; what moves elsewhere then, and what moves in that part before or after, counts. So too the log's scrollTop
 * falling, at its end, by no more than its padding below the last row (the box's height) fell then; a fall past that,
 * or with no such words in the box, is the log scrolled up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const FW = require('./lib/flicker-watch');

const rec = (shifts, seen) => ({ shifts, seen, muts: [], scroll: [], lsOk: true, frames: [], inks: [] });
const moved = { n: 'div.md@i3', p: [32, 99, 1005, 58], c: [16, 35, 1021, 95] };
const fresh = { n: 'div.md@i4', p: [0, 0, 0, 0], c: [16, 621, 1021, 20] };

test('a shift under the opening block or while the page is hidden is left out', () => {
  const seen = [{ t: 1000, vis: 0, hid: true, s: '', cover: true, bare: false }, { t: 2100, vis: 5, hid: false, s: 'idle', cover: false, bare: false }];
  const j = FW.judge(rec([{ t: 2053, v: 0.5, input: false, src: [moved, fresh] }, { t: 2101, v: 0.3, input: false, src: [moved] }], seen), 0, 5000);
  assert.equal(j.cls, 0, 'the first under the block, the second in the frame the block went');
  assert.deepEqual(j.shiftsLeftOut, { unseen: 2, appearing: 0, ownBox: 0 });
});

test('a shift whose every source had no box before is left out; one with a source that moved counts', () => {
  const seen = [{ t: 0, vis: 5, hid: false, s: 'idle', cover: false, bare: false }];
  const j = FW.judge(rec([{ t: 1300, v: 0.05, input: false, src: [fresh, { ...fresh, n: 'div.tool-head@i4' }] }, { t: 1500, v: 0.07, input: false, src: [fresh, moved] }], seen), 0, 5000);
  assert.equal(j.cls, 0.07);
  assert.deepEqual(j.shiftsLeftOut, { unseen: 0, appearing: 1, ownBox: 0 });
});

/* A stand-in frame for openingWatch(): its documents hold the elements put in their `els` by id, its timers never fire,
   load() gives the frame a new document (the webview's blank page, which keeps the frame's window and so the watch)
   and tells the window's DOMContentLoaded listeners, and changes(recs) hands the watch's observer a reading of the
   changes to the document it observes, which is the frame's document now or gets nothing. */
function standInFrame() {
  const told = [];
  const loaded = [];
  const doc = () => { const els = new Map(); return { els, getElementById: (id) => els.get(id) || null, body: { dataset: {} } }; };
  const state = { observer: null, target: null };
  const ctx = {
    window: { __fwOpening: (e) => told.push(e) },
    document: doc(),
    location: { protocol: 'vscode-webview:', search: '?id=view-1', href: 'vscode-webview://h/index.html?id=view-1' },
    performance: { timeOrigin: 0, now: () => Date.now() },
    URLSearchParams,
    setTimeout: () => 0,
    addEventListener: (type, fn) => { if (type === 'DOMContentLoaded') loaded.push(fn); },
    MutationObserver: class { constructor(cb) { state.observer = cb; } observe(t) { state.target = t; } disconnect() { state.target = null; } },
  };
  vm.createContext(ctx);
  vm.runInContext(`(${FW.openingWatch})({ maxMs: 60000 })`, ctx);
  const el = (id, data = {}) => ({ nodeType: 1, id, dataset: data, querySelector: () => null });
  return {
    told, state, el,
    get els() { return ctx.document.els; },
    observing: () => state.target === ctx.document,
    load() { ctx.document = doc(); for (const fn of loaded) fn({ type: 'DOMContentLoaded' }); },
    changes(recs) { if (state.target === ctx.document && state.observer) state.observer(recs); },
  };
}

test('openingWatch tells the block shown and taken away from the changes to the document, the page timers held back', () => {
  const p = standInFrame();
  assert.deepEqual(p.told.map((e) => [e.splash, e.by]), [[false, 'look']], 'the blank document it starts in has no block');
  p.load();
  assert.equal(p.observing(), true, 'it reads the document of the blank page the frame then loads');
  const block = p.el('atSplash', { conversation: 'c1' });
  p.els.set('atSplash', block);
  p.changes([{ addedNodes: [block], removedNodes: [] }]);
  const log = p.el('log');
  p.els.set('log', log);
  p.changes([{ addedNodes: [log], removedNodes: [] }]);
  assert.equal(p.observing(), true, 'and reads on while the block is over the page written into it');
  p.els.delete('atSplash');
  p.changes([{ addedNodes: [], removedNodes: [block] }]);
  assert.deepEqual(p.told.map((e) => [e.splash, e.by, e.conv, e.view]), [[false, 'look', '', 'view-1'], [true, 'change', 'c1', 'view-1'], [false, 'change', '', 'view-1']]);
  assert.equal(p.observing(), false, 'and lets the changes go once the page has its log and no block');
});

test('openingWatch tells a block put in and taken out again between two readings of the changes', () => {
  const p = standInFrame();
  p.load();
  const block = p.el('atSplash', { conversation: 'c2' });
  const log = p.el('log');
  p.els.set('log', log);
  p.changes([{ addedNodes: [block, log], removedNodes: [] }, { addedNodes: [], removedNodes: [block] }]);
  assert.deepEqual(p.told.slice(1).map((e) => [e.splash, e.by, e.conv]), [[true, 'change', 'c2'], [false, 'change', '']]);
  assert.equal(p.observing(), false);
});

/* A stand-in chat page for watch(): a log of two rows, and footer#bottom holding the form #composer, its row of buttons
   #tools and the message box #input. frame(t) draws a frame at wall-clock time t (the page's animation-frame callbacks
   run then), shift(t, v, nodes) hands the page's layout-shift observer an entry of score v whose sources are `nodes`,
   run(fn, ...args) runs one of lib/flicker-watch.js's in-page functions there, and take(), the page's own clearing of
   its box once the panel took the message. */
function standInPage() {
  let now = 1000;
  const frames = [];
  let shifts = null;
  const el = (tag, id = '', parent = null, data = {}) => {
    const n = { nodeType: 1, tagName: tag.toUpperCase(), id, className: '', dataset: data, children: [], parentElement: parent, textContent: '', value: '',
      closest(sel) { for (let e = n; e; e = e.parentElement) if (sel === 'footer' ? e.tagName === 'FOOTER' : sel === '[data-id]' && !!e.dataset.id) return e; return null; },
      contains(x) { for (let e = x; e; e = e.parentElement) if (e === n) return true; return false; },
      getBoundingClientRect: () => ({ height: 20 }), getClientRects: () => [{}], dispatchEvent: () => true, matches: () => false, querySelectorAll: () => [] };
    if (parent) parent.children.push(n);
    return n;
  };
  const body = el('body');
  const log = el('main', 'log', body);
  Object.assign(log, { scrollTop: 300, scrollHeight: 900, clientHeight: 600, isConnected: true });
  const rows = [el('div', '', log, { id: 'i1' }), el('div', '', log, { id: 'i2' })];
  const footer = el('footer', 'bottom', body);
  const form = el('form', 'composer', footer);
  const input = el('textarea', 'input', form);
  const tools = el('div', 'tools', form);
  let submitted = 0;
  form.requestSubmit = () => { submitted++; };
  const byId = new Map([log, footer, form, input, tools].map((e) => [e.id, e]));
  const ctx = {
    document: { body, hidden: false, getElementById: (id) => byId.get(id) || null, querySelector: (sel) => (sel === '#log' ? log : null), addEventListener() {} },
    location: { protocol: 'vscode-webview:' },
    performance: { timeOrigin: 0, now: () => now },
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; },
    getComputedStyle: (e) => ({ visibility: 'visible', opacity: '1', overflowY: 'auto', paddingBottom: `${(e && e.pad) || 0}px` }),
    MutationObserver: class { observe() {} disconnect() {} },
    PerformanceObserver: class { constructor(cb) { this.cb = cb; } observe(o) { if (o.type === 'layout-shift') shifts = this.cb; } },
    Event: class { constructor(type) { this.type = type; } },
    addEventListener() {}, setTimeout: () => 0, innerHeight: 800, innerWidth: 300, devicePixelRatio: 1,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  /* What it gives back, as plain values of this realm (as Playwright's evaluate gives them). */
  const run = (fn, ...args) => JSON.parse(JSON.stringify(vm.runInContext(`(${fn})(${args.map((a) => JSON.stringify(a)).join(', ')})`, ctx)) ?? null);
  run(FW.watch, { log: '#log', maxMs: 600000 });
  return {
    input, footer, rows, log, submitted: () => submitted, run,
    frame(t) { now = t; for (const fn of frames.splice(0)) fn(t); },
    at(t) { now = t; },
    shift(t, v, nodes) { shifts({ getEntries: () => [{ startTime: t, value: v, hadRecentInput: false, sources: nodes.map((node) => ({ node, previousRect: { x: 0, y: 649, width: 289, height: 146 }, currentRect: { x: 0, y: 454, width: 289, height: 341 } })) }] }); },
    take() { input.value = ''; },
  };
}

test('the message box made taller by words the step sent, until the panel takes them, is left out; what else moves counts', () => {
  const p = standInPage();
  const script = 'Flicker side card\nPlay: [{"type":"text","delta":"Listing the files first."}]';
  for (const t of [1000, 1016.7, 1033.3]) p.frame(t);
  p.at(1040);
  assert.equal(p.run(FW.sendFromBox, script), true);
  assert.deepEqual([p.input.value, p.submitted()], [script, 1], 'the words go in the box and the form is sent, as sendThroughForm does');
  /* As recorded on the side bar's card moment: the footer taller in the next frame, and back in the frame after the
     panel's answer emptied the box, 26 ms later. */
  p.frame(1050);
  p.shift(1050, 0.10517, [p.footer]);
  p.frame(1066.7);
  p.at(1070);
  p.take();
  p.frame(1083.3);
  p.shift(1076.4, 0.10517, [p.footer]);
  p.frame(1100);
  /* Later on: the footer moving by itself, and a row and the footer moving together while the box held the words. */
  p.frame(1300);
  p.shift(1300, 0.004, [p.footer]);
  const got = p.run(FW.take, 0);
  assert.deepEqual(got.boxes.map((b) => [b.after, b.at, b.gone, b.to]), [[1016.7, 1040, 1083.3, 1100]], 'held from the frame before the last one drawn before it, to the frame after the box let go');
  assert.equal(got.shifts.every((s) => s.src.every((x) => x.box === true)), true, 'each source is in the part of the page that holds the box');
  const before = FW.judge({ ...got, boxes: [] }, 1000, 1400);
  assert.equal(before.cls, 0.21434, 'read without the box\'s stretch, as before: the two moves of the box counted');
  const j = FW.judge(got, 1000, 1400);
  assert.equal(j.cls, 0.004, 'the box holding the step\'s words is left out, the footer moving later is not');
  assert.deepEqual(j.shiftsLeftOut, { unseen: 0, appearing: 0, ownBox: 2 });
  const mixed = FW.judge({ ...got, shifts: [...got.shifts, { t: 1060, v: 0.03, input: false, src: [{ n: 'div@i2', p: [0, 100, 289, 20], c: [0, 80, 289, 20] }, got.shifts[0].src[0]] }] }, 1000, 1400);
  assert.equal(mixed.cls, 0.034, 'a shift with a source outside the box\'s part counts though it comes while the box holds the words');
});

test('the log following its end down as the box lets go of the step\'s words has not scrolled up; a fall past the padding\'s, or with no such words, has', () => {
  const p = standInPage();
  /* The log's scrollTop, scrollHeight and padding below its last row (the box's height), its view 826 high. */
  const at = (top, h, pad) => Object.assign(p.log, { scrollTop: top, scrollHeight: h, clientHeight: 826, pad });
  at(0, 826, 105);
  for (const t of [1000, 1016.7]) p.frame(t);
  p.at(1020);
  p.run(FW.sendFromBox, 'Flicker side card\nPlay: [{"type":"text","delta":"Listing the files first."}]');
  /* As recorded on the side bar's card moment on macOS: the box taller for the script, the log following its end; then
     the box short again once the panel took it, the log's end coming down 234 px, its scrollTop down to 0, and the
     message's row put in in the same frame; the log at its end again in the next. */
  at(161.3, 987, 339);
  p.frame(1033.3);
  p.take();
  at(0, 956, 105);
  p.frame(1050);
  at(130, 956, 105);
  p.frame(1066.7);
  p.frame(1083.3);
  const got = p.run(FW.take, 0);
  assert.deepEqual(got.scroll.map((s) => [s.top, s.h, s.pb]), [[0, 826, 105], [161.3, 987, 339], [0, 956, 105], [130, 956, 105]], 'each reading has the padding below the last row');
  assert.deepEqual(got.boxes.map((b) => [b.gone, b.to]), [[1050, 1066.7]]);
  assert.deepEqual(FW.judge(got, 1000, 1200).back, [], 'the scrollTop fell by no more than the padding did, while the box held the step\'s words');
  assert.equal(FW.judge({ ...got, boxes: [] }, 1000, 1200).back.length, 1, 'with no words of the step\'s in the box, the same fall counts');
  const past = { ...got, scroll: got.scroll.map((s) => (s.t === 1050 ? { ...s, pb: 289 } : s)) };
  assert.deepEqual(FW.judge(past, 1000, 1200).back.map((b) => [b.from, b.to, b.pb]), [[161.3, 0, [339, 289]]], 'a fall past what the padding lost counts');
});

test('words the panel takes before a frame shows them leave the box\'s stretch closed, and a later move of the box counts', () => {
  const p = standInPage();
  for (const t of [1000, 1016.7]) p.frame(t);
  p.at(1020);
  p.run(FW.sendFromBox, 'Hold steady, flicker 1');
  p.take();
  for (const t of [1033.3, 1050, 1066.7]) p.frame(t);
  p.shift(1066.7, 0.02, [p.footer]);
  const got = p.run(FW.take, 0);
  assert.deepEqual(got.boxes.map((b) => [b.gone, b.to]), [[1033.3, 1050]]);
  assert.equal(FW.judge(got, 1000, 1100).cls, 0.02);
});
