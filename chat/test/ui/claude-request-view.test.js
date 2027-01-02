// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The view of every request card on a Claude Code or OpenCode page, with a command or not, worked out by one function
 * (media/claude-command-cap.js viewFor) as the Claude Code panel's new look works out the view of a card over its
 * message box: the log's height and the 35px over it, at most the page's (its root's when that is more), less the blocks
 * the bar under the log shows in its flow and the panel's button to the latest message inside its edge. A card with a
 * command is given it by claude-command-cap.js, one without by media/claude-box-cap.js; the bar's fade over the log and
 * the 16px under the message box are in neither.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../media/claude-command-cap.js');
const B = require('../../media/claude-box-cap.js');
const { at } = require('./page-order');

/* The page's button to the latest message as its style gives it while it is hidden: 28px, border-box, a 1px edge. */
const JUMP = Object.freeze({ height: '28px', boxSizing: 'border-box', borderTopWidth: '1px', borderBottomWidth: '1px', paddingTop: '3px', paddingBottom: '3px', display: 'none' });

/*
 * A small page: the log `log` high on a page `innerHeight` high (its body `body` high); under the log the bar, its
 * status line `status` high when shown and its dock `dock` high, inside the bar's own 24px of fade and 16px under; the
 * hidden button to the latest message. Elements have children, classes, attributes, a style and the measures the two
 * scripts read; the frame callbacks they ask for run on flush().
 */
function page({ innerHeight = 799, log = 764, dock = 76, status = 0, body = innerHeight } = {}) {
  const frames = [];
  const LINE = 18;
  const bar = { children: [], get offsetHeight() { return 24 + this.children.reduce((a, b) => a + (b.hidden ? 0 : b.clientHeight), 0) + 16; } };
  const statusEl = { id: 'status', hidden: !status, clientHeight: status, own: { display: status ? 'flex' : 'none', position: 'static' } };
  const dockEl = { id: 'dock', hidden: false, clientHeight: dock, own: { display: 'block', position: 'relative' } };
  bar.children.push(statusEl, dockEl);
  const ids = { log: { clientHeight: log }, bottom: bar, toBottom: { hidden: true, clientHeight: 0, own: JUMP } };
  const doc = {
    activeElement: null,
    body: { offsetHeight: body, own: { fontSize: '13px', getPropertyValue: (k) => (k === '--vscode-chat-font-size' ? '13px' : '') } },
    createElement: (tag) => node(tag),
    createTreeWalker: () => ({ nextNode: () => null }),
    getElementById: (id) => ids[id] || null,
  };
  doc.defaultView = {
    innerHeight,
    getComputedStyle: (e) => e.own || ({ lineHeight: `${LINE}px`, fontSize: '13px', paddingTop: '5px', paddingBottom: '5px', getPropertyValue: () => '' }),
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; },
  };
  function node(tag, cls = '') {
    const e = {
      tagName: tag.toUpperCase(), className: cls, children: [], parent: null, attrs: {}, dataset: {}, hidden: false, listeners: {}, _text: '',
      style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; }, getPropertyValue(k) { return this.props[k] || ''; } },
      rect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }, scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientTop: 1, offsetWidth: 334,
      get isConnected() { return true; },
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
      set textContent(t) { this._text = String(t); this.children = []; },
      get classList() { const list = () => this.className.split(/\s+/).filter(Boolean); return { contains: (c) => list().includes(c) }; },
      get nextElementSibling() { const p = this.parent; return p ? p.children[p.children.indexOf(this) + 1] || null : null; },
      append(...kids) { for (const k of kids) { if (typeof k === 'string') { this._text += k; continue; } k.parent = this; this.children.push(k); } },
      after(k) { const p = this.parent; k.parent = p; p.children.splice(p.children.indexOf(this) + 1, 0, k); },
      before(...kids) { const p = this.parent; for (const k of kids) { k.parent = p; p.children.splice(p.children.indexOf(this), 0, k); } },
      remove() { const p = this.parent; if (p) p.children.splice(p.children.indexOf(this), 1); this.parent = null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      hasAttribute(k) { return k in this.attrs; },
      toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return !!on; },
      addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
      removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); },
      contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
      /* The two scripts ask a card for its shown command and its change's box. */
      querySelector(sel) {
        const has = (c, ...names) => names.every((n) => c.classList.contains(n));
        if (sel === ':scope > .perm-what.mono:not([hidden])') return this.children.find((c) => has(c, 'perm-what', 'mono') && !c.hidden) || null;
        if (sel === ':scope > .perm-diff') return this.children.find((c) => has(c, 'perm-diff')) || null;
        return null;
      },
      querySelectorAll(sel) { return sel === C.LINES ? (this.lines || []) : []; },
      getClientRects() { return this.hidden ? [] : [this.rect]; },
      getBoundingClientRect() { return this.rect; },
    };
    return e;
  }
  /* An open request card: with a short command in its box, or with only a title and a detail. */
  const card = (command) => {
    const c = node('div', 'permission');
    c.append(node('div', 'perm-title'));
    let box = null;
    if (command) {
      box = node('div', 'perm-what mono');
      box.textContent = command;
      c.append(box);
    }
    c.append(node('div', 'perm-detail'));
    return { card: c, box };
  };
  const flush = () => { while (frames.length) frames.shift()(); };
  return { doc, bar, statusEl, dockEl, ids, card, flush };
}
const viewOn = (c) => c.style.props['--view'];

test('the view is the log and the 35px over it, at most the page, less the bar\'s blocks and the panel\'s button inside its edge', () => {
  /* The panel's card over its message box, measured on its page 799px and 999px high: the button 26, the row over the
     message box 0 and the message box 76 come off. */
  assert.equal(C.viewFor(page().doc), 697);
  assert.equal(C.viewFor(page({ innerHeight: 999, log: 964 }).doc), 897);
  assert.equal(C.viewFor(page({ dock: 106 }).doc), 667, 'a message box two rows high');
  /* The bar's own room is no block: its fade over the log and the room under the message box are not taken. */
  const p = page();
  assert.equal(p.bar.offsetHeight, 116);
  assert.equal(C.viewFor(p.doc), 799 - 76 - 26, 'not the page less the bar\'s height, 683');
  /* A block the bar shows over the message box comes off too, as one over the panel's message box does. */
  assert.equal(C.viewFor(page({ status: 20 }).doc), 677);
});

test('on a Codex page, whose card stands in the log under the page\'s header, the view is the log alone, less the bar\'s blocks', () => {
  const codex = (o) => { const p = page(o); p.doc.body.dataset = { look: 'codex' }; return p; };
  assert.equal(C.viewFor(codex().doc), 764 - 76 - 26, 'not the 35px over the log, which the log cuts such a card at');
  /* The short tab of the window step: a log of 269px on a page 300px high, the bar's blocks 147.7px high. */
  assert.equal(C.viewFor(codex({ innerHeight: 300, log: 269, dock: 121.7 }).doc), 269 - 121.7 - 26);
  assert.equal(C.viewFor(page({ innerHeight: 300, log: 269, dock: 121.7 }).doc), 300 - 121.7 - 26, 'a Claude Code or OpenCode page keeps the strip');
  assert.equal(C.viewOf(764, 799, 102, 0), 662);
  assert.equal(C.viewOf(764, 799, 102), 697, 'the strip by default');
});

test('the page\'s height is its body\'s when that is more, as the panel takes its root\'s', () => {
  assert.equal(C.viewFor(page({ innerHeight: 799, log: 864, body: 850 }).doc), 850 - 102);
  assert.equal(C.viewFor(page({ innerHeight: 799, log: 864, body: 600 }).doc), 799 - 102, 'a body less high than the page: the page');
  const p = page();
  delete p.doc.body;
  assert.equal(C.viewFor(p.doc), 697, 'a page without a body: its own height');
});

test('a card with a command and one without are given the same view, and both follow the page', () => {
  const p = page();
  const withCommand = p.card('echo short');
  const without = p.card(null);
  C.paint(withCommand.card, withCommand.box, p.doc);
  B.paint(withCommand.card, p.doc);
  B.paint(without.card, p.doc);
  p.flush();
  assert.equal(viewOn(withCommand.card), '697px', 'the command card: from claude-command-cap.js');
  assert.equal(viewOn(without.card), '697px', 'the card without a command: from claude-box-cap.js, by the same function');

  /* The message box grows to two rows and the page is taller: each card is laid out again for its view. */
  p.dockEl.clientHeight = 106;
  p.ids.log.clientHeight = 964;
  p.doc.defaultView.innerHeight = 999;
  p.doc.body.offsetHeight = 999;
  C.paint(withCommand.card, withCommand.box, p.doc);
  B.paint(withCommand.card, p.doc);
  B.paint(without.card, p.doc);
  p.flush();
  assert.equal(viewOn(withCommand.card), '867px');
  assert.equal(viewOn(without.card), '867px');

  /* An answered card lets go of its view. */
  without.card.className = 'permission settled';
  B.paint(without.card, p.doc);
  assert.equal(viewOn(without.card), undefined);
});

test('the page loads the command card\'s script, which has the view, before the one of the other cards', () => {
  assert.ok(at('claude-command-cap.js') >= 0 && at('claude-box-cap.js') > at('claude-command-cap.js'));
  assert.equal(typeof C.viewFor, 'function');
});
