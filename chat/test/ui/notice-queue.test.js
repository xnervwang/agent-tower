// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notices over the message box of a Claude Code or OpenCode page that take turns, as Claude Code's panel queues its
 * banners (media/notice-queue.js): which shows, in what order, the "N of M" button that shows the next one, the queue
 * drawn on nodes, and the page putting its banner of files left out in it while Codex's page has none.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Q = require('../../media/notice-queue.js');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const ids = (q) => q.notices.map((n) => n.id);
const up = (...list) => list.reduce((q, n) => Q.added(q, n), { notices: [], chosen: undefined });

test('an answer comes first, then an error, a warning and any other notice; the latest first within a rank', () => {
  const q = up({ id: 'w', rank: 'warning' }, { id: 'n1', rank: 'normal' }, { id: 'a', rank: 'answer' }, { id: 'e', rank: 'error' }, { id: 'n2', rank: 'normal' }, { id: 'odd', rank: 'other' });
  assert.deepEqual(ids(q), ['a', 'e', 'w', 'odd', 'n2', 'n1']);
  assert.equal(Q.shown(q), 'a');
  assert.deepEqual(Q.RANKS, ['normal', 'warning', 'error', 'answer']);
});

test('one above "normal" shows at once; a "normal" one waits behind the one shown', () => {
  let q = up({ id: 'n1', rank: 'normal' }, { id: 'n2', rank: 'normal' });
  q = Q.next(q);
  assert.equal(Q.shown(q), 'n1', 'the second of two shown');
  q = Q.added(q, { id: 'n3', rank: 'normal' });
  assert.equal(Q.shown(q), 'n1', 'a normal one does not take its place');
  q = Q.added(q, { id: 'w', rank: 'warning' });
  assert.equal(Q.shown(q), 'w', 'a warning does, first in the queue');
  q = Q.next(q);
  assert.equal(Q.shown(q), 'n3');
});

test('the next one after the last is the first; one taken away while shown gives way to the first', () => {
  let q = up({ id: 'b', rank: 'error' }, { id: 'a', rank: 'answer' });
  assert.equal(Q.shown(q), 'a');
  q = Q.next(q);
  assert.equal(Q.shown(q), 'b');
  q = Q.next(q);
  assert.equal(Q.shown(q), 'a', 'round again');
  q = Q.next(q);
  q = Q.removed(q, 'b');
  assert.equal(Q.shown(q), 'a');
  assert.equal(Q.shown(Q.removed(q, 'a')), undefined, 'none up');
  assert.deepEqual(Q.next({ notices: [], chosen: undefined }), { notices: [], chosen: undefined });
});

test('the button reads "N of M" while more than one is up, with the name and title Claude Code\'s panel gives it', () => {
  assert.equal(Q.pager(up({ id: 'a', rank: 'answer' })), null, 'one alone has none');
  let q = up({ id: 'a', rank: 'answer' }, { id: 'n', rank: 'normal' }, { id: 'w', rank: 'warning' });
  assert.deepEqual(Q.pager(q), { text: '1 of 3', label: '1 of 3, next notice', title: 'Next notice' });
  q = Q.next(Q.next(q));
  assert.equal(Q.pager(q).text, '3 of 3');
});

/* Nodes enough for the queue to draw on. */
function fakeDom() {
  let focused = null;
  class Node {
    constructor(tag, cls) {
      this.tag = tag; this.className = cls || ''; this.children = []; this.parentNode = null; this.attrs = {}; this.listeners = {};
      this.textContent = '';
      const own = new Set(this.className.split(' ').filter(Boolean));
      this.classList = { toggle: (c, on) => { if (on) own.add(c); else own.delete(c); }, remove: (c) => own.delete(c), contains: (c) => own.has(c) };
    }
    get firstChild() { return this.children[0] || null; }
    get nextSibling() { const p = this.parentNode; return p ? p.children[p.children.indexOf(this) + 1] || null : null; }
    get isConnected() { return !!this.parentNode; }
    append(...n) { for (const c of n) { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); } }
    insertBefore(n, ref) {
      if (n.parentNode) n.remove();
      const i = ref ? this.children.indexOf(ref) : -1;
      n.parentNode = this;
      if (i < 0) this.children.push(n); else this.children.splice(i, 0, n);
    }
    remove() { const p = this.parentNode; if (p) { p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(t, f) { this.listeners[t] = f; }
    focus() { focused = this; }
    querySelector(sel) {
      const c = sel.replace(/^\./, '');
      for (const k of this.children) { if (k.classList.contains(c)) return k; const d = k.querySelector(sel); if (d) return d; }
      return null;
    }
    fire(t) { this.listeners[t]({ preventDefault() { this.prevented = true; } }); }
  }
  global.document = { get activeElement() { return focused; } };
  const el = (tag, cls, text) => { const n = new Node(tag, cls); if (text) n.textContent = text; return n; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  return { el, icon, Node };
}
const banner = (dom) => {
  const node = dom.el('div', 'att-banner');
  const close = dom.el('button', 'att-banner-close');
  node.append(dom.icon('error'), dom.el('span', 'att-banner-text'), close);
  return { node, close };
};

test('drawn on nodes: those waiting are marked, the one shown has the button before its ×, and a click shows the next', () => {
  const dom = fakeDom();
  try {
    const nq = Q.create({ el: dom.el, icon: dom.icon });
    const a = banner(dom), b = banner(dom);
    nq.put(a.node, 'answer', 'Couldn’t attach a.zip.', a.close);
    assert.equal(a.node.querySelector('.next-notice'), null, 'one alone has no button');
    nq.put(b.node, 'error', 'Something failed.', b.close);
    assert.equal(b.node.classList.contains('notice-waits'), true, 'the error waits behind the answer');
    assert.equal(a.node.classList.contains('notice-waits'), false);
    const box = a.node.querySelector('.next-notice');
    assert.ok(box, 'the answer shows the button');
    assert.equal(box.nextSibling, a.close, 'before its ×');
    const btn = box.firstChild;
    assert.equal(btn.querySelector('.next-notice-words').textContent, '1 of 2');
    assert.equal(btn.attrs['aria-label'], '1 of 2, next notice');
    assert.equal(btn.title, 'Next notice');
    assert.ok(btn.querySelector('.codicon-chevron-right'), 'with a caret');
    btn.focus();
    btn.fire('click');
    assert.equal(a.node.classList.contains('notice-waits'), true);
    assert.equal(b.node.classList.contains('notice-waits'), false);
    assert.equal(b.node.querySelector('.next-notice').nextSibling, b.close, 'the button moved to the one shown');
    assert.equal(btn.querySelector('.next-notice-words').textContent, '2 of 2');
    assert.equal(document.activeElement, btn, 'the focus stays on it');
    nq.put(b.node, 'error', 'Something failed.', b.close);
    assert.equal(b.node.classList.contains('notice-waits'), false, 'the same words again change nothing');
    nq.put(a.node, 'answer', 'Couldn’t attach b.zip.', a.close);
    assert.equal(a.node.classList.contains('notice-waits'), false, 'new words show it again, first');
    nq.drop(a.node);
    assert.equal(a.node.classList.contains('notice-waits'), false);
    assert.equal(b.node.classList.contains('notice-waits'), false);
    assert.equal(b.node.querySelector('.next-notice'), null, 'one left has no button');
  } finally { delete global.document; }
});

test('the page has one queue: made once by chat.js, the same one for the parts of the page that have a notice of their own', () => {
  const dom = fakeDom();
  try {
    assert.equal(Q.forPage(), null, 'none before chat.js makes it');
    const made = Q.forPage({ el: dom.el, icon: dom.icon });
    assert.equal(Q.forPage(), made);
    assert.equal(Q.forPage({ el: dom.el, icon: dom.icon }), made, 'made once');
    assert.notEqual(Q.create({ el: dom.el, icon: dom.icon }), made);
  } finally { delete global.document; }
});

test('the page loads the queue, puts its banner of files left out in it as an answer, and Codex\'s page has none', () => {
  assert.ok(pageAt('notice-queue.js') > 0 && pageAt('notice-queue.js') < pageAt('chat.js'), 'before chat.js');
  assert.match(PAGE, /const noticeQueue = AGENT !== 'Codex' && window\.NoticeQueue \? window\.NoticeQueue\.forPage\(\{ el, icon \}\) : null;/);
  const paint = /function paintLeftOut\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(paint, /if \(leftOut\.text\) noticeQueue\.put\(leftOutEl, 'answer', leftOut\.text, leftOutEl\.querySelector\('\.att-banner-close'\)\);\n\s*else noticeQueue\.drop\(leftOutEl\);/);
  assert.doesNotMatch(/function paintTrust\(trusted\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1], /noticeQueue/, 'the trust line always shows, as Claude Code\'s does');
});

test('those waiting are not drawn, and the button is in the quiet ink, its digits even, its words beside the ×', () => {
  assert.match(CSS, /\.notice-waits \{\n  display: none !important;\n\}/);
  const btn = /\n\.next-notice-btn \{([^}]*)\}/.exec(CSS)[1];
  for (const rule of ['color: var(--at-ink-quiet);', 'font-variant-numeric: tabular-nums;', 'white-space: nowrap;', 'height: 24px;', 'padding: 0 2px 0 6px;']) assert.ok(btn.includes(rule), rule);
  assert.match(CSS, /\.next-notice-btn:hover \{\n  color: var\(--at-fg\);\n  background: var\(--at-fill-hover\);\n\}/);
  assert.match(CSS, /\.att-banner:has\(> \.next-notice\) > \.att-banner-text::before \{\n  width: calc\(24px \+ 4\.5em\);\n\}/);
});
