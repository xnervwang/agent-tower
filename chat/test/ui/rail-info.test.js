// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two sizes: the list of your messages beside the rail is 280 pixels wide
 * with 44 characters a row; and the information box's rows, the same for every agent.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const CSS = chatText.style();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test('the list of your messages is 280 pixels wide, a row of at most 44 characters', () => {
  assert.match(CSS, /#outline \{[^}]*width: min\(280px, calc\(100% - 60px\)\);/);
  const rows = C.outlineRows([{ id: 'i1', kind: 'user', text: 'y'.repeat(60), at: 1 }, { id: 'i2', kind: 'user', text: 'short', at: 2 }], []);
  assert.deepEqual(rows.map((r) => r.label), [`${'y'.repeat(44)}…`, 'short'], '44 characters and then the ellipsis');
});

test('a Codex conversation lists a completed compaction as a rule to the next of your messages, and its bookmarks', () => {
  const items = [{ id: 'u1', kind: 'user', text: 'first', at: 1 }, { id: 'c1', kind: 'compaction', status: 'completed', at: 5 },
    { id: 'c2', kind: 'compaction', status: 'running', at: 6 }, { id: 't1', kind: 'text', text: 'Why it failed', at: 7 },
    { id: 'u2', kind: 'user', text: 'second', at: 8 }, { id: 'c3', kind: 'compaction', status: 'completed', at: 9 }];
  const rows = C.outlineRows(items, new Set(['t1']), { rules: true, clock: (ms) => `14:0${ms}` });
  assert.deepEqual(rows.map((r) => [r.kind, r.label, r.target]), [['user', 'first', undefined],
    ['rule', 'Context compacted 14:05', 'u2'], ['bookmark', 'Why it failed', undefined], ['user', 'second', undefined], ['rule', 'Context compacted 14:09', '']]);
  assert.deepEqual(C.outlineRows(items, new Set(['t1'])).map((r) => [r.kind, r.label]), [['user', 'first'], ['compaction', 'Compacted'],
    ['compaction', 'Compacting…'], ['bookmark', 'Why it failed'], ['user', 'second'], ['compaction', 'Compacted']], 'other agents as before');
  const JS = chatText.script();
  assert.match(JS, /LOOK === 'codex' \? \{ rules: true, own: true, clock: \(ms\) => \(KIT \? KIT\.stamp\(ms, false\)/);
  assert.match(JS, /if \(row\.classList\.contains\('outline-rule'\)\) \{\n\s*if \(row\.dataset\.target\) jumpTo\(nodes\.get\(row\.dataset\.target\)\);\n\s*else \{ scrollEnd\(\);/);
  assert.match(JS, /const markTip = hook\('markTip'\);\n\s*host\.markBtn = actButton\('reply-mark', 'bookmark', markTip \? markTip\(false\) : 'Bookmark the reply'\);\n\s*host\.acts\.append\(host\.markBtn\);\n\s*const cxMore = hook\('replyMore'\);\n\s*if \(cxMore\) cxMore\(host\);/,
    'a Codex reply has Bookmark too');
  assert.match(CSS, /\.outline-rule \.outline-line \{[^}]*height: 1px;/);
});

test('every conversation\'s information box has the rows it is given, starting with its session', async () => {
  for (const engine of ['codex', 'claude', 'opencode']) {
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: [] });
    conversation.engine = engine;
    conversation.title = 'Import bank statements';
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
      info: async () => [{ label: 'Session', value: 'thr_1' }] });
    try {
      panel.fromPage({ type: 'ready' });
      await settle();
      panel.fromPage({ type: 'info' });
      await settle();
      assert.deepEqual(panel.posted.filter((m) => m.type === 'info').pop().rows, [{ label: 'Session', value: 'thr_1' }], engine);
    } finally { chat.dispose(); }
  }
});

test('on Codex\'s page the rail\'s buttons and its list rows show their hover text in a box the page draws', () => {
  assert.deepEqual({ ...C.CODEX_RAIL_WORDS }, { railTop: 'Top of the conversation', railPrev: 'Previous message',
    navBtn: 'Your messages in this conversation - click one to jump to it', railNext: 'Next message', railBottom: 'Bottom of the conversation' });
  assert.equal(C.RAIL_TIP_CHARS, 220);
  assert.deepEqual(C.railRowTip('10:02', 'short one'), [['cx-tip-sub', '10:02'], ['cx-tip-main', 'short one']]);
  const long = C.railRowTip('10:02', 'x'.repeat(300))[1][1];
  assert.equal(long, 'x'.repeat(220), 'the first 220 characters, with no ellipsis after them');
  const PAGE = chatText.script();
  const part = PAGE.slice(PAGE.indexOf("if (LOOK === 'codex') {\n    let tipBox = null"), PAGE.indexOf("outlineList.addEventListener('scroll', hideTip);"));
  assert.ok(part.length > 0, 'the page has that part');
  assert.match(part, /b\.removeAttribute\('title'\);\n\s+b\.setAttribute\('aria-label', C\.CODEX_RAIL_WORDS\[id\]\);/, 'no title of the browser\'s own');
  assert.match(part, /list\.left - b\.width - 4 >= 8 \? \{ left: list\.left - b\.width - 4, top: r\.top \} : \{ left: list\.left \+ 4, top: r\.bottom \+ 2 \}/,
    'a row\'s box left of the list at its height, else over the list under the row');
  assert.match(PAGE, /if \(LOOK === 'codex'\) row\._tip = C\.railRowTip\(r\.at \? stamp\(r\.at\) : '', said\);\n\s+else row\.title = /, 'a row of the list has no title there');
  assert.match(PAGE, /if \(LOOK === 'panel'\) navBtn\.title = /);
  assert.match(CSS, /\.rail-tip \.cx-tip-main \{ white-space: pre-wrap; overflow-wrap: anywhere; \}/);
});

/* The part of media/chat.js that draws the boxes of the rail's buttons and of its list's rows on Codex's page, run on
   the stand-in DOM of home-dom.js: the rail's five buttons and the list of your messages with two rows. The test runs
   the part's timers (run) and tells its MutationObservers that the page changed (changed). */
function railPage() {
  const { Doc } = require('./home-dom');
  const doc = new Doc();
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const rail = el('div');
  rail.id = 'rail';
  for (const id of ['railTop', 'railPrev', 'navBtn', 'railNext', 'railBottom']) { const b = el('button'); b.id = id; b.title = id; rail.append(b); }
  const outlineEl = el('div');
  outlineEl.id = 'outline';
  const outlineList = el('div', 'outline-list');
  outlineEl.append(outlineList);
  doc.body.append(rail, outlineEl);
  const row = (words) => { const r = el('button', 'outline-row outline-user', words); r._tip = C.railRowTip('10:02', words); return r; };
  const rows = () => [row('Sum the October rows.'), row('Write one row for each refund.')];
  outlineList.append(...rows());
  const timers = new Map();
  let seq = 0;
  const observers = new Set();
  class Observer {
    constructor(fn) { this.fn = fn; }
    observe() { observers.add(this); }
    disconnect() { observers.delete(this); }
  }
  const PAGE = chatText.script();
  const from = PAGE.indexOf("if (LOOK === 'codex') {\n    let tipBox = null");
  const end = "outlineList.addEventListener('scroll', hideTip);";
  const to = PAGE.indexOf(end, from);
  assert.ok(from >= 0 && to > from, 'the page has the part');
  const win = { innerWidth: 1000, innerHeight: 800, CodexChrome: require('../../media/codex-chrome.js') };
  new Function('LOOK', 'el', '$', 'C', 'outlineEl', 'outlineList', 'document', 'window', 'setTimeout', 'clearTimeout', 'MutationObserver',
    `${PAGE.slice(from, to)}${end}\n}`)('codex', el, (id) => doc.getElementById(id), C, outlineEl, outlineList, doc, win,
    (fn) => { timers.set(++seq, fn); return seq; }, (id) => { timers.delete(id); }, Observer);
  const run = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
  const changed = () => { for (const o of [...observers]) o.fn([]); };
  const tips = () => doc.body.querySelectorAll('.rail-tip');
  const enter = (n) => n.dispatchEvent(doc.event('mouseenter', { bubbles: false }));
  const leave = (n) => n.dispatchEvent(doc.event('mouseleave', { bubbles: false }));
  const over = (n) => n.dispatchEvent(doc.event('mouseover'));
  const ids = (n) => String(n.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  return { doc, rail, outlineEl, outlineList, rows, run, changed, tips, enter, leave, over, ids, $: (id) => doc.getElementById(id) };
}

test('on Codex\'s page a rail button\'s box and a row\'s box are described by the button or the row while they show', () => {
  const p = railPage();
  const top = p.$('railTop');
  p.enter(top);
  p.run();
  assert.equal(p.tips().length, 1, 'the pointer resting on a button shows its box');
  const box = p.tips()[0];
  assert.equal(box.getAttribute('role'), 'tooltip');
  assert.ok(box.id, 'the box has an id');
  assert.deepEqual(p.ids(top), [box.id], 'and the button refers to it');
  p.leave(top);
  assert.equal(p.tips().length, 0);
  assert.equal(top.getAttribute('aria-describedby'), null, 'the button refers to nothing once its box goes');
  const next = p.$('railNext');
  next.setAttribute('aria-describedby', 'own-words');
  p.enter(next);
  p.run();
  assert.deepEqual(p.ids(next), ['own-words', p.tips()[0].id], 'beside words of the button\'s own');
  p.leave(next);
  assert.equal(next.getAttribute('aria-describedby'), 'own-words', 'which stay once the box goes');
  const [first, second] = p.outlineList.children;
  p.over(first);
  assert.equal(p.tips().length, 1, 'the pointer on a row shows its box at once');
  assert.deepEqual(p.ids(first), [p.tips()[0].id], 'described by the row');
  p.over(second);
  assert.equal(p.tips().length, 1, 'one box, for the row now under the pointer');
  assert.equal(first.getAttribute('aria-describedby'), null, 'the row left refers to it no more');
  assert.deepEqual(p.ids(second), [p.tips()[0].id]);
});

test('on Codex\'s page the rail\'s boxes go when their button or row is taken out or hidden, and stay through other changes', () => {
  const p = railPage();
  const [first] = p.outlineList.children;
  p.over(first);
  p.doc.body.append(p.doc.createElement('div'));
  p.changed();
  assert.equal(p.tips().length, 1, 'a change elsewhere in the page leaves the row\'s box');
  p.outlineList.replaceChildren(...p.rows());
  p.changed();
  assert.equal(p.tips().length, 0, 'the list drawn again with new rows takes the old row\'s box away');
  p.over(p.outlineList.children[0]);
  assert.equal(p.tips().length, 1);
  p.outlineEl.hidden = true;
  p.changed();
  assert.equal(p.tips().length, 0, 'closing the list takes its row\'s box away');
  const top = p.$('railTop');
  p.enter(top);
  p.run();
  assert.equal(p.tips().length, 1);
  p.rail.hidden = true;
  p.changed();
  assert.equal(p.tips().length, 0, 'the rail hidden, as with no message of yours left, takes its button\'s box away');
  assert.equal(top.getAttribute('aria-describedby'), null);
  p.enter(top);
  p.run();
  assert.equal(p.tips().length, 0, 'and none is drawn for a button hidden while its box waited');
});

test('on Codex\'s page the list of your messages leaves 12px on its left in a narrow panel', () => {
  assert.match(CSS, /#outline \{[^}]*right: calc\(var\(--sb, 0px\) \+ 36px\);/, 'its right edge 36px in, by the rail');
  assert.match(CSS, /body\[data-look="codex"\] #outline \{\n\s+width: min\(280px, calc\(100% - 48px\)\);\n\}/);
});
