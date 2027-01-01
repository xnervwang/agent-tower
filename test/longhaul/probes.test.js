// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The open probe's two moments on the way to the last reply (probes.js openLong()): the page-side watch that keeps when
   the conversation's history reaches its page (historyWatch, run here in a made-up frame), the extension-host call that
   keeps when its tab comes (OPEN_TIMED, run against a made-up vscode), and the three parts the trend reads from them. */
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const P = require('./probes');
const T = require('./trend');

/* A frame as historyWatch sees it: its own EventTarget, window, location, document and clock. `conversation` is the
   page's body data-conversation. */
function frame({ conversation = '', protocol = 'vscode-webview:' } = {}) {
  const clock = { now: 1000 };
  const ctx = { location: { protocol }, document: { body: { dataset: { conversation } } }, Date: { now: () => clock.now } };
  vm.createContext(ctx);
  vm.runInContext(`
    class EventTarget {
      addEventListener(type, fn) { (this.__l || (this.__l = [])).push({ type, fn }); }
      removeEventListener(type, fn) { this.__l = (this.__l || []).filter((x) => !(x.type === type && x.fn === fn)); }
    }
    globalThis.EventTarget = EventTarget;
    globalThis.window = new EventTarget();
    window.post = (data) => { for (const x of (window.__l || []).slice()) if (x.type === 'message') x.fn({ data }); };
  `, ctx);
  const run = (cfg) => vm.runInContext(`(${P.historyWatch.toString()})(${JSON.stringify(cfg)})`, ctx);
  /* The page's own script adding its listener for messages, as chat.js does. */
  const pageListens = () => vm.runInContext('window.addEventListener("message", (e) => { (window.__got || (window.__got = [])).push(e.data.type); }); true', ctx);
  const post = (data) => vm.runInContext(`window.post(${JSON.stringify(data)})`, ctx);
  const history = (id) => vm.runInContext(`(window.__longOpenHistory || {})[${JSON.stringify(id)}] || 0`, ctx);
  const listeners = () => vm.runInContext('(window.__l || []).length', ctx);
  return { clock, run, pageListens, post, history, listeners, ctx };
}

test('the history watch keeps the moment the first message with rows reaches the conversation\'s page', () => {
  const f = frame({ conversation: 'c1' });
  assert.strictEqual(f.run({ id: 'c1', until: 60000 }), true);
  f.pageListens();
  assert.strictEqual(f.listeners(), 2, 'the watch\'s listener goes on with the page\'s first one');
  f.clock.now = 1500; f.post({ type: 'options' });
  f.clock.now = 1600; f.post({ type: 'reset', items: [] });
  assert.strictEqual(f.history('c1'), 0, 'neither a message without rows nor an empty view is the history');
  f.clock.now = 2300; f.post({ type: 'reset', items: [{ id: 1 }] });
  assert.strictEqual(f.history('c1'), 2300);
  f.clock.now = 2900; f.post({ type: 'update', items: [{ id: 2 }] });
  assert.strictEqual(f.history('c1'), 2300, 'a later message does not move it');
  assert.strictEqual(f.listeners(), 1, 'the watch takes its listener off once it has the moment');
  assert.deepStrictEqual(JSON.parse(vm.runInContext('JSON.stringify(window.__got)', f.ctx)), ['options', 'reset', 'reset', 'update'], 'the page still takes every message');
});

test('an update with rows counts as the history too', () => {
  const f = frame({ conversation: 'c1' });
  f.run({ id: 'c1', until: 60000 });
  f.pageListens();
  f.clock.now = 1800; f.post({ type: 'update', items: [{ id: 1 }] });
  assert.strictEqual(f.history('c1'), 1800);
});

test('another conversation\'s page keeps nothing, and lets go of its listener once the time is up', () => {
  const f = frame({ conversation: 'other' });
  f.run({ id: 'c1', until: 5000 });
  f.pageListens();
  f.post({ type: 'reset', items: [{ id: 1 }] });
  assert.strictEqual(f.history('c1'), 0);
  assert.strictEqual(f.listeners(), 2);
  f.clock.now = 6000; f.post({ type: 'reset', items: [{ id: 1 }] });
  assert.strictEqual(f.history('c1'), 0);
  assert.strictEqual(f.listeners(), 1);
});

test('the watch is not put in a frame past its time, in the workbench, or twice for one conversation', () => {
  const late = frame({ conversation: 'c1' });
  late.clock.now = 70000;
  assert.strictEqual(late.run({ id: 'c1', until: 60000 }), false);
  late.pageListens();
  assert.strictEqual(late.listeners(), 1);
  const workbench = frame({ conversation: 'c1', protocol: 'vscode-file:' });
  assert.strictEqual(workbench.run({ id: 'c1', until: 60000 }), false);
  const twice = frame({ conversation: 'c1' });
  assert.strictEqual(twice.run({ id: 'c1', until: 60000 }), true);
  assert.strictEqual(twice.run({ id: 'c1', until: 60000 }), false);
  twice.pageListens();
  assert.strictEqual(twice.listeners(), 2, 'one listener of the watch\'s, not two');
});

/* A vscode as OPEN_TIMED uses it, whose command adds the conversation's tab `tabAfter` ms after it starts and ends
   `endAfter` ms after it starts. */
function fakeVscode({ tabAfter, endAfter }) {
  class TabInputCustom { constructor(id) { this.uri = { path: `/${id}/x` }; } }
  const groups = [{ tabs: [] }];
  const subs = new Set();
  const vscode = {
    TabInputCustom,
    window: { tabGroups: { all: groups, onDidChangeTabs: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; } } },
    commands: {
      executeCommand: (name, { id }) => {
        setTimeout(() => { groups[0].tabs.push({ input: new TabInputCustom(id) }); for (const fn of [...subs]) fn({}); vscode.tabAddedAt = Date.now(); }, tabAfter);
        return new Promise((ok) => setTimeout(ok, endAfter));
      },
    },
    subs,
  };
  return vscode;
}
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const openTimed = (vscode, id) => new AsyncFunction('vscode', 'require', 'arg', P.OPEN_TIMED)(vscode, require, id);

test('the tab\'s moment comes from the listener when the tab comes before the command ends', async () => {
  const vscode = fakeVscode({ tabAfter: 20, endAfter: 200 });
  const r = await openTimed(vscode, 'c1');
  assert.strictEqual(r.tabAt, vscode.tabAddedAt);
  assert.strictEqual(vscode.subs.size, 0, 'the listener is taken off');
});

test('a tab that comes after the command ends is waited for', async () => {
  const vscode = fakeVscode({ tabAfter: 250, endAfter: 20 });
  const r = await openTimed(vscode, 'c1');
  assert.ok(r.tabAt >= vscode.tabAddedAt && r.tabAt - vscode.tabAddedAt < 150, `${r.tabAt} against ${vscode.tabAddedAt}`);
  assert.strictEqual(vscode.subs.size, 0);
});

test('the trend reads the open probe\'s three parts one after another', () => {
  const get = (key, o) => T.METRICS.find((m) => m.key === key).get({ latency: { openLong: o } });
  const o = { ms: 3800, tabMs: 400, historyMs: 1500 };
  assert.strictEqual(get('latency.openLong', o), 3800);
  assert.strictEqual(get('latency.openLongTab', o), 400);
  assert.strictEqual(get('latency.openLongHistory', o), 1100);
  assert.strictEqual(get('latency.openLongDraw', o), 2300);
  assert.strictEqual(get('latency.openLongHistory', { ms: 3800, tabMs: null, historyMs: 1500 }), null, 'a moment not seen gives no part');
  assert.strictEqual(get('latency.openLongDraw', { ms: 3800, tabMs: 400, historyMs: null }), null);
});

test("a chat page's rows are its view's items, the elements of its log whose data-id is an item's; another frame has none", () => {
  const rowsIn = (doc) => { const ctx = { document: doc }; vm.createContext(ctx); return vm.runInContext(`(${P.pageRows.toString()})()`, ctx); };
  const ids = ['i1', 'i2', 'i2-row', 'i3-interrupted', 'c4', 'i10', ''];
  const log = { querySelectorAll: (sel) => (sel === '[data-id]' ? ids.map((id) => ({ dataset: { id } })) : []) };
  const page = { body: { dataset: { agent: 'Claude Code' } }, getElementById: (id) => (id === 'log' ? log : null) };
  assert.strictEqual(rowsIn(page), 3, 'i1, i2 and i10: not the parts of a row (-row, -interrupted) nor other ids');
  assert.strictEqual(rowsIn({ body: { dataset: {} }, getElementById: () => log }), null, 'a frame with no agent is no chat page');
  assert.strictEqual(rowsIn({ body: { dataset: { agent: 'Codex' } }, getElementById: () => null }), null, 'a chat frame with no log yet');
});

test('the page that keeps the most rows is named by its agent and its conversation; another frame is none', () => {
  const nameIn = (doc) => { const ctx = { document: doc }; vm.createContext(ctx); return vm.runInContext(`(${P.pageName.toString()})()`, ctx); };
  const log = {};
  assert.strictEqual(nameIn({ body: { dataset: { agent: 'Codex', conversation: 'th-1' } }, getElementById: (id) => (id === 'log' ? log : null) }), 'Codex th-1');
  assert.strictEqual(nameIn({ body: { dataset: { agent: 'Codex' } }, getElementById: () => log }), 'Codex (no conversation)');
  assert.strictEqual(nameIn({ body: { dataset: {} }, getElementById: () => log }), null, 'a frame with no agent');
  assert.strictEqual(nameIn({ body: { dataset: { agent: 'Codex', conversation: 'th-1' } }, getElementById: () => null }), null, 'no log yet');
});
