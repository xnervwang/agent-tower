// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's log as Codex's own page draws it (media/codex-timeline.js), around a turn that did not end as
 * planned: the line of a turn's reconnects, drawn again at each reconnect, removed once the turn continues, and
 * replaced by the turn's error, which the page draws in a row of its own. Also a card of the agent map, whose click
 * nothing in the log needs to catch.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CT = require('../../media/codex-timeline.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-timeline.css'), 'utf8');

const cmd = (command, extra = {}) => ({ kind: 'tool', id: extra.id || 'c1', turn: 't1', name: 'shell', at: 1000, state: 'done',
  input: JSON.stringify({ command, commandActions: [{ type: 'unknown', command }] }), ...extra });

/* A small stand-in for the elements the page draws: children, classes, attributes and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '', tabIndex: -1,
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    set innerHTML(h) { this._html = String(h); },
    get parentNode() { return this.parent; },
    get isConnected() { let n = this; while (n.parent) n = n.parent; return n.root === true; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) self.classList[want ? 'add' : 'remove'](c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    get nextElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return this.parent.children[i + 1] || null; },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    append(...kids) { for (const k of kids) { if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(k) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this.append(...kids); },
    before(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this), 0, k); },
    after(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);
const findIn = (node, re) => { if (re.test(node.className)) return node; for (const c of node.children) { const f = findIn(c, re); if (f) return f; } return null; };
const allIn = (node, re, out = []) => { if (re.test(node.className)) out.push(node); for (const c of node.children) allIn(c, re, out); return out; };
const fire = (node, type, extra = {}) => {
  const ev = { type, target: node, stopPropagation() {}, preventDefault() {}, ...extra };
  for (const fn of node.listeners[type] || []) fn(ev);
};
/* A call's row as chat.js builds one (its head, words, and a command's card). */
function toolRow(item) {
  const r = { el: el('div', 'tool tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary'), state: el('span', 'tool-state'), item };
  r.head.append(r.name, r.summary, r.state);
  r.el.append(r.head, el('div', 'tool-body'));
  return r;
}
const user = (id = 'u1', turn = 't1') => ({ el: el('div', 'msg user'), item: { kind: 'user', id, turn, at: 1000, text: 'Do it.' } });
const reply = (id = 'x1', turn = 't1') => ({ el: el('div', 'msg reply'), item: { kind: 'text', id, turn, at: 4000, text: 'Done.' } });
/* A turn's figures in a row of their own, as chat.js draws those no reply carries. */
function figures(id, turn, reason, durationMs) {
  const e = { el: el('div', 'figures'), item: { kind: 'figures', id, turn, at: 5000, reason, durationMs } };
  e.row = el('div', 'figures-row');
  e.row.append(e.el);
  return e;
}
/* A page over the entries `list` holds, which a test can add to; each new one is put in the log as chat.js would. */
function page(list, head) {
  const log = el('div', 'log');
  log.root = true;
  for (const e of list) log.append(e.row || e.el);
  const p = CT.create({ el, icon, entries: () => list, head, now: () => 6000, api: { postMessage() {} } });
  return { p, log, add: (...es) => { for (const e of es) { list.push(e); log.append(e.row || e.el); } } };
}
const shown = (e) => !e.el.classList.contains('cx-work-out') && !e.el.classList.contains('cx-group-out') && !e.el.classList.contains('cx-unshown');

/* ---------- a turn's reconnects ---------- */

test('the line of reconnects is drawn as each reconnect comes, with the signal before it, though no row of the log changed', () => {
  const u = user();
  let head = { status: 'working', retry: { attempt: 1, maxAttempts: 5, message: 'Reconnecting... 1/5', at: 2000 } };
  const { p, log } = page([u], () => head);
  p.tick();
  const lines = () => allIn(log, /\bcx-reconnect\b(?!-)/);
  assert.equal(lines().length, 1, 'the first reconnect has its line without a drawing of the log');
  assert.equal(findIn(lines()[0], /\bcx-reconnect-words\b/).textContent, 'Reconnecting 1/5');
  assert.ok(findIn(lines()[0], /\bcx-signal\b/), 'the signal before its words');
  assert.equal(u.el.nextElementSibling, lines()[0], 'after your message');
  assert.equal(allIn(log, /\bcx-think-line\b/).filter((x) => !x.hidden).length, 0, 'no Thinking line under it');
  head = { status: 'working', retry: { attempt: 2, maxAttempts: 5, message: 'Reconnecting... 2/5', at: 3000 } };
  p.tick();
  assert.equal(lines().length, 1);
  assert.equal(findIn(lines()[0], /\bcx-reconnect-words\b/).textContent, 'Reconnecting 2/5', 'the next reconnect takes it over');
  p.tick();
  assert.equal(findIn(lines()[0], /\bcx-reconnect-words\b/).textContent, 'Reconnecting 2/5');
});

test('a turn that failed after reconnecting has no Worked for line, its error the page\'s own row in place of the reconnects, and no figures of its own', () => {
  const u = user();
  let head = { status: 'working', retry: { attempt: 5, maxAttempts: 5, message: 'Reconnecting... 5/5', at: 2000 } };
  const list = [u];
  const { p, log, add } = page(list, () => head);
  p.tick();
  const error = { el: el('div', 'notice level-error', 'stream disconnected before completion: error sending request'),
    item: { kind: 'notice', id: 'n1', turn: 't1', at: 4900, level: 'error', turnError: true, text: 'stream disconnected before completion: error sending request' } };
  const end = figures('f1', 't1', 'error', 24000);
  add(error, end);
  head = { status: 'idle', retry: null };
  p.paintItem(error, error.item);
  p.paintTimeline();
  assert.equal(allIn(log, /\bcx-reconnect\b(?!-)/).length, 0, "the error takes the reconnects' place");
  assert.equal(allIn(log, /\bcx-work-line\b/).length, 0, 'no Worked for line: the turn\'s rows stay in the log, as the Claude Code panel\'s new look draws a turn');
  assert.ok(!error.el.classList.contains('cx-error-card'), 'the error is the page\'s own row (chat.js fillTurnError), not a card of Codex\'s');
  assert.equal(findIn(error.el, /\bcx-error-icon\b/), null);
  assert.ok(end.row.classList.contains('cx-unshown'), 'no figures under it');
  assert.ok(!CSS.includes('cx-error-card'));
});

test('the reconnect line disappears when the turn continues, as Codex\'s page drops the retry with the reply\'s next words, and no Worked for line appears', () => {
  const u = user();
  let head = { status: 'working', retry: { attempt: 1, maxAttempts: 5, message: 'Reconnecting... 1/5', at: 2000 } };
  const list = [u];
  const { p, log, add } = page(list, () => head);
  p.tick();
  const run = toolRow(cmd('make', { id: 'c1' }));
  const r = reply();
  const end = figures('f1', 't1', 'endTurn', 9000);
  add(run, r, end);
  head = { status: 'idle', retry: null };
  p.paintTimeline();
  assert.equal(allIn(log, /\bcx-reconnect\b(?!-)/).length, 0, 'the reconnects\' line goes');
  assert.equal(allIn(log, /\bcx-work-line\b/).length, 0, 'no Worked for line');
  assert.equal(u.el.nextElementSibling, run.el, 'the turn\'s rows follow your message');
  assert.ok(shown(run));
});

test("a card of the agent map is left to chat.js's own click: nothing of the log folds the call it names", () => {
  assert.equal(page([user()], () => ({ status: 'idle' })).p.reveal, undefined, 'nothing to open first');
});
