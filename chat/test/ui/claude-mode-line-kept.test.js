// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the page's side of an auto mode line closed on this computer (media/claude-permission-mode.js): closing a
 * line tells the extension which one, and a line the extension says was closed does not show, also on a page whose own
 * storage is empty, as after VS Code gave the page an origin with nothing kept under it. The host's side is in
 * chat/test/host/claude-mode-line-kept.test.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PM = require('../../media/claude-permission-mode.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* Just enough of a document for create(). */
class Node {
  constructor(tag, text) {
    this.tagName = tag; this.kids = []; this.attrs = {}; this.listeners = {}; this.text = text || ''; this.dataset = {}; this.parent = null;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  append(...cs) { for (const c of cs) { c.parent = this; this.kids.push(c); } }
  prepend(c) { c.parent = this; this.kids.unshift(c); }
  replaceChildren(...cs) { this.kids = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
  fire(k) { for (const fn of this.listeners[k] || []) fn({ preventDefault() {} }); }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(''); }
  set textContent(v) { this.kids = []; this.text = String(v); }
  all(pred, out = []) { for (const c of this.kids) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
}
const el = (tag, cls, text) => { const n = new Node(tag, text); n.className = cls || ''; return n; };
const icon = (name) => el('i', `codicon codicon-${name}`);
const one = (root, cls) => root.all((n) => (` ${n.className} `).includes(` ${cls} `))[0];
const memoryStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

/* An empty page in auto mode; `told` collects what it tells the extension. */
function pageWith({ store = memoryStore(), told = [] } = {}) {
  const form = el('form', 'composer');
  form.append(el('textarea', 'input'));
  const line = PM.create({ el, icon, form, store, mode: () => 'auto', empty: () => true, focus() {}, told: (kind) => told.push(kind) });
  return { form, line, store, told, box: () => one(form, 'cl-mode-line') };
}
const AUTO = { nudge: '', noticeSeen: false, fromDefaultFallback: false, available: 'available' };
const DEFAULT = { ...AUTO, fromDefaultFallback: true };

test('closing a line tells the extension which line it was, besides keeping it in the page\'s storage', () => {
  const p = pageWith();
  p.line.onAuto({ auto: DEFAULT, mode: 'auto' });
  one(p.box(), 'cl-mode-line-close').fire('click');
  assert.deepEqual(p.told, ['fromDefault'], 'the default\'s line');
  assert.deepEqual([p.store.getItem(PM.KEYS.fromDefault), p.store.getItem(PM.KEYS.on)], ['true', 'true'], 'and the page keeps both as closed');
  const q = pageWith();
  q.line.onAuto({ auto: AUTO, mode: 'auto' });
  one(q.box(), 'cl-mode-line-close').fire('click');
  assert.deepEqual(q.told, ['on'], 'Auto mode is on');
  const r = pageWith({ store: null });
  r.line.onAuto({ auto: DEFAULT, mode: 'auto' });
  one(r.box(), 'cl-mode-line-close').fire('click');
  assert.deepEqual([r.told, r.box()], [['fromDefault'], undefined], 'a page that keeps nothing itself still tells');
  const s = pageWith();
  s.line.onAuto({ auto: DEFAULT, mode: 'auto' });
  one(s.box(), 'cl-mode-line-more').fire('click');
  one(s.box(), 'cl-mode-line-more').fire('click');
  assert.deepEqual(s.told, [], 'Learn more and Show less tell nothing');
});

test('a line the extension says was closed does not show, also on a page whose own storage keeps nothing', () => {
  for (const store of [memoryStore(), null]) {
    const which = store ? 'an empty storage' : 'no storage';
    const p = pageWith({ store });
    p.line.onAuto({ auto: DEFAULT, mode: 'auto', closed: ['fromDefault', 'on'] });
    assert.equal(p.box(), undefined, `${which}: the default's line`);
    p.line.onAuto({ auto: AUTO, mode: 'auto' });
    assert.equal(p.box(), undefined, `${which}: nor Auto mode is on, also with a later message that names none`);
  }
  const q = pageWith();
  q.line.onAuto({ auto: AUTO, mode: 'auto', closed: ['on'] });
  assert.equal(q.box(), undefined, 'Auto mode is on, closed');
  q.line.onAuto({ auto: DEFAULT, mode: 'auto', closed: ['on'] });
  assert.equal(q.box().getAttribute('aria-label'), 'Auto mode is now the default', 'the default\'s line is not closed by closing the other');
  const r = pageWith();
  r.line.onAuto({ auto: DEFAULT, mode: 'auto', closed: ['toString', 'made-up', 3] });
  assert.equal(r.box().getAttribute('aria-label'), 'Auto mode is now the default', 'names that are no line\'s close none');
  const s = pageWith();
  s.line.onAuto({ auto: DEFAULT, mode: 'auto' });
  assert.notEqual(s.box(), undefined);
  s.line.onAuto({ auto: DEFAULT, mode: 'auto', closed: ['fromDefault', 'on'] });
  assert.equal(s.box(), undefined, 'a line on screen goes once the extension says it was closed');
});

test('a Claude Code page tells the extension of a closed line', () => {
  assert.match(PAGE, /told: \(kind\) => api\.postMessage\(\{ type: 'claudeAutoNoticeClosed', kind \}\)/);
  const made = PAGE.slice(PAGE.indexOf('const PM = AGENT === \'Claude Code\''), PAGE.indexOf('let fileSeq = 0;'));
  assert.ok(made.includes("type: 'claudeAutoNoticeClosed'"), 'in the deps the line is created with');
});
