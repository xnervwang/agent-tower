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
  assert.deepEqual(j.shiftsLeftOut, { unseen: 2, appearing: 0 });
});

test('a shift whose every source had no box before is left out; one with a source that moved counts', () => {
  const seen = [{ t: 0, vis: 5, hid: false, s: 'idle', cover: false, bare: false }];
  const j = FW.judge(rec([{ t: 1300, v: 0.05, input: false, src: [fresh, { ...fresh, n: 'div.tool-head@i4' }] }, { t: 1500, v: 0.07, input: false, src: [fresh, moved] }], seen), 0, 5000);
  assert.equal(j.cls, 0.07);
  assert.deepEqual(j.shiftsLeftOut, { unseen: 0, appearing: 1 });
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
