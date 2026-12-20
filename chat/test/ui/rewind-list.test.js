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
function page({ messages = SENT } = {}) {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const input = el('textarea');
  const rewound = [];
  let reads = 0;
  let before = 0;
  const rl = R.create({ el, input, now: () => NOW, userMessages: () => { reads++; return messages; }, rewindTo: (id) => rewound.push(id), before: () => { before++; } });
  return { doc, rl, input, rewound, reads: () => reads, before: () => before };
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
