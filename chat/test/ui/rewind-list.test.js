// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list of your messages to go back to before (media/rewind-list.js), which any page can draw: the messages it
 * holds, how long ago each was sent, the dialog an OpenCode page opens for /rewind and for Esc pressed twice in its
 * empty box, with the keys and the pointer as the Claude Code panel's list takes them; and how chat.js wires it to an
 * OpenCode page beside a Claude Code page's own list, which it leaves as it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/rewind-list.js');
const C = require('../../media/composer.js');
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
/* The page loads as a script, which a second declaration of a name of its would stop. */
require('../../media/chat.js');

test('the list holds the typed messages that have words, as the Claude Code panel picks them', () => {
  const list = [
    { id: 'a', text: 'hi' },
    { id: 'b', text: 'from a supervisor', origin: 'supervisor' },
    { id: 'c', text: 'passed on by Agent Tower', origin: 'tower' },
    { id: 'd', text: 'a pasted file', origin: '' },
    { id: 'w', text: 'wake up', wakeup: true },
    { id: 'p', text: 'from another conversation', origin: 'peer' },
    { id: 's', text: 'a subagent wrote', sender: 'subagent' },
    { id: 'r', text: 'its report', origin: 'subagent-report' },
    { id: 'm', text: 'its message', origin: 'subagent-message' },
    { id: 't', text: 'a task ended', origin: 'task-notification' },
    { id: 'q', text: 'not sent yet', sending: true },
    { id: 'h', text: 'taken back', hidden: true },
    { id: 'e', text: '   ' },
    { id: 'n', text: 'last' },
  ];
  assert.deepEqual(R.typedMessages(list).map((m) => m.id), ['a', 'b', 'c', 'd', 'n']);
  assert.deepEqual(R.typedMessages(null), []);
});

test('each message says how long ago it was sent, as the panel\'s list does', () => {
  assert.deepEqual([0, 59999, 60000, 30 * 60000, 3 * 3600000, 2 * 86400000, -5, 'x'].map(R.agoText), ['just now', 'just now', '1m ago', '30m ago', '3h ago', '2d ago', 'just now', 'just now']);
});

/* A document of stand-ins with what the dialog uses: classes, attributes, the focus, listeners in both phases. */
function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.listeners = {};
      this.className = '';
      this.dataset = {};
      this.hidden = false;
      this.title = '';
      this.id = '';
      this._text = '';
      this.scrolled = 0;
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        toggle: (c, on) => {
          const list = self.className.split(/\s+/).filter(Boolean).filter((x) => x !== c);
          if (on) list.push(c);
          self.className = list.join(' ');
        },
      };
    }
    get ownerDocument() { return doc; }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    click() { this.fire('click'); }
    scrollIntoView() { this.scrolled += 1; }
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) { if (ev.stopped) break; fn(ev); }
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => Object.assign(new Node(t), { namespaceURI: ns }),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

const NOW = 10 * 86400000;
const SENT = [
  { id: 'u1', text: 'Fix the sum', at: NOW - 3 * 86400000 },
  { id: 'u2', text: 'wake up', at: NOW - 3600000, wakeup: true },
  { id: 'u3', text: '  Now the tests  ', at: NOW - 2 * 3600000 },
  { id: 'u4', text: 'And the docs', at: NOW - 30000 },
];
/* With `older`, the page's view begins after the conversation's start: each read of the messages before it waits in
   `asks` ({ from, resolve, reject }) until the test answers it. */
function page({ messages = SENT, older = false } = {}) {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const input = el('textarea');
  const rewound = [];
  const asks = [];
  let reads = 0;
  let before = 0;
  const more = older ? { hasOlder: () => true, readOlder: (from) => new Promise((resolve, reject) => asks.push({ from, resolve, reject })) } : {};
  const rl = R.create({ el, input, now: () => NOW, userMessages: () => { reads++; return typeof messages === 'function' ? messages() : messages; }, rewindTo: (id) => rewound.push(id), before: () => { before++; }, ...more });
  return { doc, rl, input, rewound, asks, reads: () => reads, before: () => before };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);
const rowsOf = (doc) => doc.body.querySelectorAll('.cl-rewind-row');

test('the dialog lists your messages newest first, each with how long ago it was sent, the latest current and the focus on the box', () => {
  const p = page();
  assert.equal(p.reads(), 0, 'nothing is read before it opens');
  p.rl.open();
  assert.equal(p.reads(), 1);
  assert.equal(p.before(), 1, "the page's other boxes are closed first");
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.ok(cover && p.rl.dialogOpen());
  const box = byClass(cover, 'cl-dialog-box');
  assert.ok(box.classList.contains('cl-rewind-box'), "in the look of a Claude Code page's Rewind to before…");
  assert.deepEqual([box.getAttribute('role'), box.getAttribute('aria-modal'), box.getAttribute('aria-label')], ['dialog', 'true', 'Rewind to before\u2026']);
  assert.equal(byClass(box, 'cl-dialog-title').textContent, 'Rewind to before\u2026');
  assert.deepEqual(byClass(box, 'cl-dialog-head').childNodes.map((n) => n.className), ['cl-dialog-step', 'cl-dialog-title', 'cl-dialog-head-slot', 'cl-icon-btn'],
    "the parts of a Claude Code page's dialog title bar");
  assert.ok(byClass(box, 'cl-dialog-content').contains(byClass(box, 'cl-rewind-list')));
  const rows = rowsOf(p.doc);
  assert.deepEqual(rows.map((r) => [r.dataset.itemId, byClass(r, 'cl-rewind-text').textContent, byClass(r, 'cl-rewind-ago').textContent]),
    [['u4', 'And the docs', 'just now'], ['u3', 'Now the tests', '2h ago'], ['u1', 'Fix the sum', '3d ago']], 'a scheduled prompt is left out');
  assert.deepEqual(rows.map((r) => r.classList.contains('cl-current')), [true, false, false]);
  assert.equal(byClass(box, 'cl-rewind-list').getAttribute('aria-activedescendant'), rows[0].id);
  assert.equal(rows[0].getAttribute('role'), 'option');
  assert.equal(p.doc.activeElement, box, 'no row takes the focus when it opens');
});

test('the arrows on the box move the current message and Enter picks it: the dialog closes, then it goes back to before that message', () => {
  const p = page();
  p.rl.open();
  const box = byClass(p.doc.body, 'cl-dialog-box');
  const down = box.fire('keydown', { key: 'ArrowDown' });
  assert.equal(down.defaultPrevented, true);
  box.fire('keydown', { key: 'ArrowDown' });
  box.fire('keydown', { key: 'ArrowDown' });
  assert.deepEqual(rowsOf(p.doc).map((r) => r.classList.contains('cl-current')), [false, false, true], 'it stops at the oldest');
  box.fire('keydown', { key: 'ArrowUp' });
  box.fire('keydown', { key: 'Enter' });
  assert.deepEqual(p.rewound, ['u3']);
  assert.equal(p.rl.dialogOpen(), false);
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  assert.equal(p.doc.activeElement, p.input, 'the message box takes the focus back');
});

test('the pointer makes the row under it current, and a click picks it', () => {
  const p = page();
  p.rl.open();
  const rows = rowsOf(p.doc);
  rows[2].fire('mousemove');
  assert.deepEqual(rows.map((r) => r.classList.contains('cl-current')), [false, false, true]);
  rows[1].click();
  assert.deepEqual(p.rewound, ['u3']);
  assert.equal(p.rl.dialogOpen(), false);
});

test('Esc, the close button and a press outside the box close it without going back; with no message of yours it says so', () => {
  const p = page();
  p.rl.open();
  const esc = p.doc.body.fire('keydown', { key: 'Escape' });
  assert.equal(esc.defaultPrevented && esc.stopped, true, 'Esc goes no further, so the page does not stop a turn with it');
  assert.equal(p.rl.dialogOpen(), false);
  p.rl.open();
  byClass(p.doc.body, 'cl-icon-btn').click();
  assert.equal(p.rl.dialogOpen(), false);
  p.rl.open();
  const cover = byClass(p.doc.body, 'cl-cover');
  byClass(cover, 'cl-dialog-box').fire('mousedown');
  assert.equal(p.rl.dialogOpen(), true, 'a press inside the box keeps it');
  cover.fire('mousedown');
  assert.equal(p.rl.dialogOpen(), false);
  assert.deepEqual(p.rewound, []);
  const none = page({ messages: [{ id: 'w', text: 'wake up', wakeup: true }] });
  none.rl.open();
  assert.equal(byClass(none.doc.body, 'cl-dialog-message').textContent, 'No messages to rewind to yet');
  assert.equal(rowsOf(none.doc).length, 0);
});

test('opened again, it reads the messages again and the dialog it had is gone', () => {
  const p = page();
  p.rl.open();
  p.rl.open();
  assert.equal(p.reads(), 2);
  assert.equal(p.doc.body.querySelectorAll('.cl-cover').length, 1);
  assert.notEqual(rowsOf(p.doc)[0].id, '', 'each row has an id the list names as its current one');
});

/* ---------- your messages before the view's: Show older messages ---------- */

const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
const olderBtn = (doc) => doc.body.querySelector('.cl-rewind-older-btn');
const noteOf = (doc) => doc.body.querySelector('.cl-rewind-note');
const idsOf = (doc) => rowsOf(doc).map((r) => r.dataset.itemId);
const currentOf = (doc) => rowsOf(doc).findIndex((r) => r.classList.contains('cl-current'));

test('without messages before the view\'s to read there is no Show older messages under the list', () => {
  const p = page();
  p.rl.open();
  assert.equal(byClass(p.doc.body, 'cl-rewind-older'), null);
  assert.equal(R.olderOf({ hasOlder: () => false, readOlder: () => null }), null, 'not while the view begins at the conversation\'s start');
  assert.equal(R.olderOf({ hasOlder: () => true }), null, 'nor on a page that cannot read them');
  assert.equal(typeof R.olderOf({ hasOlder: () => true, readOlder: () => null }).read, 'function');
});

test('Show older messages under the list reads your messages before the view\'s a page at a time and lists them under the others', async () => {
  const p = page({ older: true });
  p.rl.open();
  const content = byClass(p.doc.body, 'cl-dialog-content');
  assert.deepEqual(content.childNodes.map((n) => n.className), ['cl-rewind-list', 'cl-rewind-older'], 'under the list, as the panel has it');
  const btn = olderBtn(p.doc);
  assert.equal(btn.textContent, 'Show older messages');
  assert.equal(noteOf(p.doc).hidden, true);
  assert.equal(p.asks.length, 0, 'nothing is read before it is pressed');

  btn.click();
  assert.deepEqual(p.asks.map((a) => a.from), [null], 'the first page ends where the view begins');
  assert.equal(btn.textContent, 'Loading older messages\u2026');
  assert.equal(btn.getAttribute('aria-disabled'), 'true');
  btn.click();
  assert.equal(p.asks.length, 1, 'pressed again while it reads, it reads nothing more');
  p.asks[0].resolve({ prompts: [{ id: 'o1', text: 'older one', at: NOW - 5 * 86400000 }, { id: 'ow', text: 'a wake-up', at: NOW, wakeup: true }, { id: 'o2', text: 'older two', at: NOW - 4 * 86400000 }],
    from: { key: 1, at: 50, before: null } });
  await flush();
  assert.deepEqual(idsOf(p.doc), ['u4', 'u3', 'u1', 'o2', 'o1'], 'newest first, after the ones of the view, a scheduled prompt left out');
  assert.equal(byClass(rowsOf(p.doc)[3], 'cl-rewind-ago').textContent, '4d ago');
  assert.equal(currentOf(p.doc), 3, 'the first of them is the current row');
  assert.equal(byClass(p.doc.body, 'cl-rewind-list').getAttribute('aria-activedescendant'), rowsOf(p.doc)[3].id);
  assert.equal(btn.textContent, 'Show older messages');
  assert.equal(btn.getAttribute('aria-disabled'), null);
  assert.ok(byClass(p.doc.body, 'cl-rewind-older').contains(btn), 'still offered while more are left');

  /* A page without one of your messages reads on, as the panel's list does, until one has one or none are left. */
  btn.click();
  assert.deepEqual(p.asks[1].from, { key: 1, at: 50, before: null }, 'the next page ends where the one before began');
  p.asks[1].resolve({ prompts: [{ id: 'op', text: 'from another conversation', origin: 'peer', at: NOW }], from: { key: 1, at: 20, before: null } });
  await flush();
  assert.deepEqual(p.asks.map((a) => a.from), [null, { key: 1, at: 50, before: null }, { key: 1, at: 20, before: null }]);
  assert.equal(btn.textContent, 'Loading older messages\u2026', 'still reading');
  p.asks[2].resolve({ prompts: [{ id: 'o0', text: 'the first', at: NOW - 6 * 86400000 }], from: null });
  await flush();
  assert.deepEqual(idsOf(p.doc), ['u4', 'u3', 'u1', 'o2', 'o1', 'o0']);
  assert.equal(olderBtn(p.doc), null, 'none left: the button goes');
  assert.equal(noteOf(p.doc).hidden, true, 'and nothing is said, since this read found one');

  rowsOf(p.doc)[4].click();
  assert.deepEqual(p.rewound, ['o1'], 'picking one of them goes back to before it, as picking any other does');
  assert.equal(p.rl.dialogOpen(), false);
});

test('a read that finds none says so and the button goes; one that fails says so and leaves the button to try again', async () => {
  const p = page({ older: true });
  p.rl.open();
  const box = byClass(p.doc.body, 'cl-dialog-box');
  const btn = olderBtn(p.doc);
  btn.focus();
  btn.click();
  p.asks[0].reject(new Error('the transcript could not be read'));
  await flush();
  assert.equal(noteOf(p.doc).textContent, 'Couldn\u2019t load older messages. Try again.');
  assert.equal(noteOf(p.doc).getAttribute('role'), 'status', 'told to a screen reader');
  assert.equal(noteOf(p.doc).hidden, false);
  assert.equal(btn.textContent, 'Show older messages');
  assert.ok(box.contains(btn));
  btn.click();
  assert.equal(noteOf(p.doc).hidden, true, 'the line goes while it reads again');
  assert.deepEqual(p.asks.map((a) => a.from), [null, null], 'again from where it failed');
  p.asks[1].resolve({ prompts: [], from: null });
  await flush();
  assert.equal(noteOf(p.doc).textContent, 'No older messages to rewind to');
  assert.equal(noteOf(p.doc).hidden, false);
  assert.equal(olderBtn(p.doc), null);
  assert.equal(p.doc.activeElement, box, 'the box takes the focus the button had');
  assert.deepEqual(idsOf(p.doc), ['u4', 'u3', 'u1']);
});

test('the current row stays where the reader moved it while the older ones were read; the arrows on the button move it as on the box', async () => {
  const p = page({ older: true });
  p.rl.open();
  const box = byClass(p.doc.body, 'cl-dialog-box');
  const btn = olderBtn(p.doc);
  btn.focus();
  const down = btn.fire('keydown', { key: 'ArrowDown' });
  assert.equal(down.defaultPrevented, true);
  assert.equal(currentOf(p.doc), 1, 'the arrows pressed on Show older messages move the current row');
  btn.click();
  box.fire('keydown', { key: 'ArrowDown' });
  p.asks[0].resolve({ prompts: [{ id: 'o1', text: 'older one', at: 0 }], from: { key: 1, at: 3, before: null } });
  await flush();
  assert.equal(currentOf(p.doc), 2, 'moved while they were read, it stays');
  assert.equal(p.doc.activeElement, btn, 'the button keeps the focus while more are left');
});

test('with no message of yours in the view but some before it, the dialog says so above Show older messages, and the ones read take that line\'s place', async () => {
  const p = page({ older: true, messages: [{ id: 'w', text: 'wake up', wakeup: true }] });
  p.rl.open();
  const content = byClass(p.doc.body, 'cl-dialog-content');
  assert.deepEqual(content.childNodes.map((n) => n.className), ['cl-dialog-message', 'cl-rewind-older']);
  assert.equal(byClass(content, 'cl-dialog-message').textContent, 'No messages to rewind to yet');
  olderBtn(p.doc).click();
  p.asks[0].resolve({ prompts: [{ id: 'o1', text: 'older one', at: 0 }], from: { key: 1, at: 3, before: null } });
  await flush();
  assert.deepEqual(content.childNodes.map((n) => n.className), ['cl-rewind-list', 'cl-rewind-older']);
  assert.deepEqual(idsOf(p.doc), ['o1']);
  assert.equal(currentOf(p.doc), 0);
  byClass(p.doc.body, 'cl-dialog-box').fire('keydown', { key: 'Enter' });
  assert.deepEqual(p.rewound, ['o1']);
});

test('a read that ends after the dialog closed changes nothing', async () => {
  const p = page({ older: true });
  p.rl.open();
  olderBtn(p.doc).click();
  p.doc.body.fire('keydown', { key: 'Escape' });
  assert.equal(p.rl.dialogOpen(), false);
  p.asks[0].resolve({ prompts: [{ id: 'o1', text: 'older one', at: 0 }], from: null });
  await flush();
  assert.equal(p.doc.body.querySelectorAll('.cl-rewind-row').length, 0);
});

/* ---------- the view drawn anew while the list is open ---------- */

/* The page's messages under the view's ids, `drop` of the view's first items gone back behind Show older messages:
   each message's turn is three items (its message, the reply and the turn's figures). */
const TURNS = ['first', 'second', 'third', 'fourth'];
const viewOf = (from) => TURNS.slice(from).map((text, k) => ({ id: `i${3 * k + 1}`, text, at: NOW - (4 - TURNS.indexOf(text)) * 3600000 }));

test('the view drawn anew while the list is open, the list is drawn again from its rows as they are, and picking the row it had goes back to before the same message', () => {
  let view = viewOf(0);
  const p = page({ messages: () => view });
  p.rl.open();
  const box = byClass(p.doc.body, 'cl-dialog-box');
  assert.deepEqual(idsOf(p.doc), ['i10', 'i7', 'i4', 'i1']);
  box.fire('keydown', { key: 'ArrowDown' });
  box.fire('keydown', { key: 'ArrowDown' });
  assert.equal(byClass(rowsOf(p.doc)[currentOf(p.doc)], 'cl-rewind-text').textContent, 'second');
  /* The first turn goes back behind Show older messages: three items leave the view's top, and "second", i4 till now, is i1. */
  view = viewOf(1);
  p.rl.refresh();
  assert.deepEqual(idsOf(p.doc), ['i7', 'i4', 'i1'], 'the rows under the ids of the view as it is now, the message that went no longer listed');
  assert.equal(byClass(rowsOf(p.doc)[currentOf(p.doc)], 'cl-rewind-text').textContent, 'second', 'the current row is the same message');
  assert.equal(byClass(p.doc.body, 'cl-rewind-list').getAttribute('aria-activedescendant'), rowsOf(p.doc)[currentOf(p.doc)].id);
  assert.equal(p.doc.body.querySelectorAll('.cl-rewind-list').length, 1, 'one list in the box');
  box.fire('keydown', { key: 'Enter' });
  assert.deepEqual(p.rewound, ['i1'], 'the id "second" has now, not the one "third" took');
});

test('drawn again, the current row whose message went is the oldest left; the arrows move it one row, the focus that was on a row goes to the box', () => {
  let view = viewOf(0);
  const p = page({ messages: () => view });
  p.rl.open();
  const box = byClass(p.doc.body, 'cl-dialog-box');
  for (let k = 0; k < 3; k++) box.fire('keydown', { key: 'ArrowDown' });
  rowsOf(p.doc)[3].focus();
  view = viewOf(2);
  p.rl.refresh();
  assert.deepEqual(idsOf(p.doc), ['i4', 'i1']);
  assert.equal(currentOf(p.doc), 1, '"first" went: the oldest left is current');
  assert.equal(p.doc.activeElement, box, 'the row that had the focus is gone');
  box.fire('keydown', { key: 'ArrowUp' });
  assert.equal(currentOf(p.doc), 0, 'one row up: the keys go to the list drawn last only');
  assert.equal(p.reads(), 2, 'the messages read again');
});

test('drawn again, the older messages read for it go and their read begins again, from the view as it is now', async () => {
  let view = viewOf(0);
  const p = page({ older: true, messages: () => view });
  p.rl.open();
  olderBtn(p.doc).click();
  p.asks[0].resolve({ prompts: [{ id: 'o1-1', text: 'zeroth', at: 0 }], from: { key: 1, at: 3, before: null } });
  await flush();
  assert.deepEqual(idsOf(p.doc), ['i10', 'i7', 'i4', 'i1', 'o1-1']);
  view = viewOf(1);
  p.rl.refresh();
  assert.deepEqual(idsOf(p.doc), ['i7', 'i4', 'i1'], 'what was read before the view went with the view it was read for');
  assert.equal(olderBtn(p.doc).textContent, 'Show older messages');
  olderBtn(p.doc).click();
  assert.deepEqual(p.asks[1].from, null, 'read again from where the view begins now, the turn that went first');
  /* A read begun before the list was drawn again changes nothing. */
  const stale = page({ older: true, messages: () => view });
  stale.rl.open();
  olderBtn(stale.doc).click();
  stale.rl.refresh();
  stale.asks[0].resolve({ prompts: [{ id: 'o1-1', text: 'zeroth', at: 0 }], from: null });
  await flush();
  assert.deepEqual(idsOf(stale.doc), ['i7', 'i4', 'i1']);
  assert.equal(olderBtn(stale.doc).textContent, 'Show older messages');
});

test('a page draws an open list again once its rows are drawn anew, a Claude Code page\'s own dialog as an OpenCode page\'s', () => {
  const reset = PAGE.slice(PAGE.indexOf("if (m.type === 'reset') {"), PAGE.indexOf("} else if (m.type === 'update') {"));
  const rows = reset.slice(reset.indexOf('makeRows(m.items || [], () => {'));
  assert.ok(rows.length > 0);
  const at = rows.indexOf("if (CL && typeof CL.refreshRewind === 'function') CL.refreshRewind();\n        if (REW) REW.refresh();");
  assert.ok(at > 0, 'in what runs once the rows are made, every reset, a drop among them');
  assert.ok(at > rows.indexOf('heldReply.release();'), 'with the rows of the new view made');
  assert.ok(at > rows.indexOf('if (m.head) applyHead(m.head);'), 'and its head, which says whether the view begins after the conversation\'s start');
  const extras = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
  assert.match(extras, /refreshRewind: \(\) => \{ if \(dialog && dialog\.kind === 'rewind'\) drawRewind\(\); \},/, 'only the dialog of Rewind to before…');
  const own = extras.slice(extras.indexOf('function drawRewind()'), extras.indexOf('\n    }\n', extras.indexOf('function drawRewind()')));
  assert.match(own, /dialog\.rewind = Rewind\.draw\(\{[^\n]*previous: dialog\.rewind \|\| null,/, 'drawn over the list it had, which keeps its current row');
});

test('a Claude Code and an OpenCode page read your messages before the view\'s from the host for their lists, while their log offers Show older messages', () => {
  const extras = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
  const own = extras.slice(extras.indexOf('function drawRewind()'), extras.indexOf('\n    }\n', extras.indexOf('function drawRewind()')));
  assert.match(own, /older: Rewind\.olderOf\(deps\)/, "a Claude Code page's own dialog");
  const cl = PAGE.slice(PAGE.indexOf("const CL = AGENT === 'Claude Code' && window.ClaudeExtras ? window.ClaudeExtras.create("), PAGE.indexOf('fixHeld:', PAGE.indexOf('const CL = ')));
  const rew = PAGE.slice(PAGE.indexOf("const REW = AGENT === 'OpenCode' && window.RewindList ? window.RewindList.create("), PAGE.indexOf(': null;', PAGE.indexOf('const REW = ')));
  for (const [name, made] of [['Claude Code', cl], ['OpenCode', rew]]) {
    assert.match(made, /rewindTo: \(itemId\) => api\.postMessage\(\{ type: 'rewind', itemId \}\), hasOlder, readOlder,/, `${name}: the same rewind for a message read before the view`);
  }
  assert.match(PAGE, /const hasOlder = \(\) => !!\(head && head\.earlier === true && caps\.earlier === true && !earlierAsk\.none\);/,
    'offered as the log offers Show older messages: the view begins after the start, the host can read before it, and none turned out to be there');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'rewindOlder', seq, from: from \|\| null \}\);/);
  const take = PAGE.slice(PAGE.indexOf('function takeMessage(m) {'));
  assert.ok(take.indexOf("if (m.type === 'rewindOlder') { tookOlder(m); return; }") > 0
    && take.indexOf("if (m.type === 'rewindOlder') { tookOlder(m); return; }") < take.indexOf('if (CC && CC.handles(m.type))'), 'its answers taken before any part of the page');
  assert.ok(PAGE.indexOf('const hasOlder = ') < PAGE.indexOf('const CL = '), 'made before the lists that take it');
});

/* ---------- an OpenCode page ---------- */

test('an OpenCode page makes its own list, reading its messages as a Claude Code page\'s list reads them', () => {
  const at = PAGE.indexOf("const REW = AGENT === 'OpenCode' && window.RewindList ? window.RewindList.create(");
  assert.ok(at > 0, 'made for an OpenCode page only');
  assert.ok(at > PAGE.indexOf('const AGENT = ') && at > PAGE.indexOf('const EX = '), 'made once the page knows its agent and its export dialog');
  const made = PAGE.slice(at, PAGE.indexOf(': null;', at));
  assert.match(made, /userMessages: \(\) => userEntries\.filter\(\(u\) => u\.item && u\.item\.id\)\.map\(\(u\) => \(\{ id: u\.item\.id, text: String\(u\.item\.text \|\| ''\), at: u\.item\.at,\n\s*wakeup: u\.item\.wakeup === true, origin: u\.item\.origin \|\| '', sender: \(u\.item\.sender && u\.item\.sender\.kind\) \|\| '', sending: u\.item\.sending === true,\n\s*hidden: u\.item\.hidden === true \}\)\),/);
  assert.match(made, /rewindTo: \(itemId\) => api\.postMessage\(\{ type: 'rewind', itemId \}\),/, "the same rewind as Rewind to here on a message: OpenCode's, of the files and the conversation");
  assert.match(made, /now: \(\) => hostNow\(\)/);
  assert.match(made, /before: \(\) => \{ closeMenu\(\); if \(EX && EX\.dialogOpen\(\)\) EX\.close\(\); \}/);
  assert.ok(pageAt('rewind-list.js') > pageAt('claude-signs.js') && pageAt('rewind-list.js') < pageAt('claude-extras.js') && pageAt('rewind-list.js') < pageAt('chat.js'),
    'loaded after the marks it draws, before claude-extras.js and chat.js');
});

/* The block of the page's commands of an ACP program's page, an OpenCode one's among them (pageCommands). */
const BLOCK = (() => {
  const i = PAGE.indexOf("    if (CAPS.has('acpCommands')) {\n      if (!modelSel.hidden && !modelSel.disabled && effortNow()) {");
  return i < 0 ? '' : PAGE.slice(i, PAGE.indexOf('\n    }\n', i));
})();

test('/rewind on an OpenCode page opens the list where the conversation can rewind, under Session as Rewind, without hiding an OpenCode command of the name', () => {
  assert.match(BLOCK, /if \(REW && caps\.rewind\) \{\n\s*own\(\{ name: 'rewind', description: 'Go back to before one of your messages', icon: 'discard', aliases: \['checkpoint', 'undo'\],\n\s*run: \(\) => openAfterPick\(\(\) => REW\.open\(\)\) \}\);\n\s*\}/);
  const own = [{ name: 'rewind', description: 'Go back to before one of your messages', icon: 'discard', aliases: ['checkpoint', 'undo'] }];
  const how = { agentName: 'OpenCode' };
  const row = C.slashItems([], own, '', how).find((c) => c.name === 'rewind');
  assert.deepEqual([row.label, row.section, row.page, row.note], ['Rewind', 'Session', true, 'Code and conversation'], "the Claude Code panel's Rewind row");
  assert.ok(C.slashItems([], own, 'undo', how).some((c) => c.name === 'rewind'), 'found by its other names');
  const theirs = C.slashItems([{ name: 'rewind', description: "OpenCode's own" }], own, 'rewind', how).filter((c) => c.name === 'rewind');
  assert.deepEqual(theirs.map((c) => [c.page === true, c.description]), [[false, "OpenCode's own"]], 'an OpenCode command of the name keeps its place');
});

test('Esc twice within 800 ms in the empty box of an idle OpenCode conversation opens the list, in a part of its own after a Claude Code page\'s', () => {
  const keys = /input\.addEventListener\('keydown', \(e\) => \{([\s\S]*?)\n {2}\}\);\n/.exec(PAGE)[1];
  const claude = keys.indexOf('CL.openRewind();');
  const mine = keys.indexOf("    /* On an OpenCode page, Esc pressed twice the same way opens its own list (listRewindsOnEsc). */\n"
    + "    if (AGENT === 'OpenCode' && e.key === 'Escape' && !composing && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.repeat && !goalMode) {\n"
    + '      const twice = C.escTwice({ last: escAt, now: Date.now(), closes: !nothingOpen(), counts: listRewindsOnEsc() });\n'
    + '      escAt = twice.last;\n'
    + '      if (twice.open) {\n'
    + '        e.preventDefault();\n'
    + '        e.stopPropagation();\n'
    + '        REW.open();\n'
    + '        return;\n'
    + '      }\n'
    + '    }\n');
  assert.ok(claude > 0 && mine > claude, 'after the part a Claude Code page counts with');
  assert.ok(mine < keys.indexOf('if (menu && menu.items.length && !composing) {'), 'before the list\'s keys');
  assert.match(PAGE, /const listRewindsOnEsc = \(\) => AGENT === 'OpenCode' && !!REW && caps\.rewind === true && !input\.value\n\s*&& !!head && head\.status === 'idle' && !pageAsk && !REW\.dialogOpen\(\) && !openPermission\(\) && !dockedAsk\(\);/,
    'only on an OpenCode page that can rewind, with the box empty, the conversation idle, nothing asked and the list closed');
  /* The count is the page's one: on an OpenCode page the Claude Code part leaves it as it is but where the key closed
     something, which this part does too, so the two run on the same key without counting it twice. */
  assert.deepEqual(C.escTwice({ last: 1000, now: 1200, counts: false }), { open: false, last: 1000 });
  const first = C.escTwice({ last: 0, now: 1000, counts: true });
  const leftBy = C.escTwice({ last: first.last, now: 1500, counts: false });
  assert.deepEqual(C.escTwice({ last: leftBy.last, now: 1500, counts: true }), { open: true, last: 0 });
  assert.deepEqual(C.escTwice({ last: 1000, now: 1200, closes: true, counts: true }), { open: false, last: 0 }, 'an Esc that closes a list or a box starts again');
});
