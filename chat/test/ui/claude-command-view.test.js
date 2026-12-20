// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The view of a Claude Code or OpenCode command card (media/claude-command-cap.js viewNow, underOf and jumpOf), from which the card's room
 * and its command box's height are worked out, as the Claude Code panel's new look works it out: the log's height and
 * the 35px over it, at most the page's, less what is under the card. The panel sums the heights of the blocks under its
 * card one by one: the rows over the message box and the message box with its edge, and its button to the latest
 * message, 28px high with a 1px edge, which it lays out even while the button is hidden. The 16px under the message box,
 * the fade over the bar and a menu placed over the message box are not among them. The measures here are those of the
 * panel's page in a window of 1440 by 700, 900 and 1100 pixels, its page 346 pixels wide and 599, 799 and 999 high under
 * a 35px head.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/claude-command-cap.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
/* The command box's height at most, as claude-command-cap.css gives it: 40% of the view and 1.85 of the chat's 13px lines. */
const capOf = (view) => view * 0.4 + 1.85 * 13;
const near = (a, b, d = 0.5) => Math.abs(a - b) <= d;
/* The button to the latest message as its style gives it, hidden or shown. */
const JUMP = Object.freeze({ height: '28px', boxSizing: 'border-box', borderTopWidth: '1px', borderBottomWidth: '1px', paddingTop: '3px', paddingBottom: '3px' });

/* A block of the bar under the log `height` high: shown or not (`shown`), placed over the others or not (`position`). */
const block = (height, { shown = true, position = 'static' } = {}) => ({ clientHeight: shown ? height : 0, hidden: !shown, own: { display: shown ? 'block' : 'none', position } });
/* A small page for paint(): the log `log` high on a page `innerHeight` high; under it the bar with `around` of fade over
   its blocks and `pad` under them, holding `blocks`, and the button to the latest message (`jump` its style, `shown`
   whether it is laid out, none when `jump` is null); the frame callbacks it is given are run by flush(). */
function page({ innerHeight = 799, log = 764, blocks = [block(106)], around = 24, pad = 16, jump = JUMP, shown = false } = {}) {
  const frames = [];
  const held = blocks.reduce((a, b) => a + b.clientHeight, 0);
  const ids = {
    log: { clientHeight: log },
    bottom: { clientHeight: around + held + pad, offsetHeight: around + held + pad, children: blocks, own: { paddingTop: `${around}px`, paddingBottom: `${pad}px` } },
  };
  if (jump) ids.toBottom = { hidden: !shown, clientHeight: shown ? C.innerOf(jump) : 0, own: jump };
  const doc = {
    activeElement: null,
    createElement: (tag) => node(tag),
    createTreeWalker: () => ({ nextNode: () => null }),
    getElementById: (id) => ids[id] || null,
  };
  doc.defaultView = {
    innerHeight,
    getComputedStyle: (e) => e.own || { lineHeight: '19.305px', fontSize: e.mono ? '12.87px' : '13px', paddingTop: '5px', paddingBottom: '5px' },
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; },
  };
  function node(tag, cls = '') {
    return {
      tagName: tag.toUpperCase(), className: cls, children: [], parent: null, attrs: {}, dataset: {}, hidden: false, _text: '',
      style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } },
      rect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }, scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientTop: 1, offsetWidth: 314,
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
      addEventListener() { },
      contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
      querySelector: () => null,
      querySelectorAll: () => [],
      getClientRects() { return this.hidden ? [] : [this.rect]; },
      getBoundingClientRect() { return this.rect; },
    };
  }
  const card = node('div', 'permission');
  const box = node('div', 'perm-what mono');
  box.mono = true;
  card.append(node('div', 'perm-title'), box, node('div', 'perm-desc'));
  box.textContent = 'python3 -c "print(1)"';
  const flush = () => { while (frames.length) frames.shift()(); };
  return { doc, card, box, flush, ids };
}
/* The view paint() gives the card of page `p`. */
function viewOn(p) {
  C.paint(p.card, p.box, p.doc);
  p.flush();
  return parseFloat(p.card.style.props['--view']);
}

test('the card\'s view is the page less the message box and the panel\'s 26px for its button to the latest message', () => {
  /* The panel's page 799px high: its message box 106px high under the card and its button 26px inside its edge, a view
     of 667px and a command box of at most 290.85px; with a message box of 76px, 697px and 302.85px. */
  assert.equal(viewOn(page()), 667);
  assert.ok(near(capOf(667), 290.85, 0.005));
  assert.equal(viewOn(page({ blocks: [block(76)] })), 697);
  assert.ok(near(capOf(697), 302.85, 0.005));
  /* Windows of 700 and 1100 pixels: pages of 599 and 999, views of 467 and 867, boxes of at most 210.85px and 370.85px. */
  assert.equal(viewOn(page({ innerHeight: 599, log: 564 })), 467);
  assert.equal(viewOn(page({ innerHeight: 999, log: 964 })), 867);
  assert.ok(near(capOf(867), 370.85, 0.005));
});

test('the blocks the bar shows count one by one, and not the bar\'s own room around them', () => {
  const base = viewOn(page());
  assert.equal(viewOn(page({ around: 0, pad: 0 })), base, 'not the fade over the bar, nor the room under the message box');
  assert.equal(viewOn(page({ around: 42, pad: 30 })), base);
  assert.equal(viewOn(page({ blocks: [block(24), block(106)] })), base - 24, 'a row over the message box counts');
  assert.equal(viewOn(page({ blocks: [block(24, { shown: false }), block(106)] })), base, 'a hidden row does not');
  assert.equal(viewOn(page({ blocks: [block(300, { position: 'absolute' }), block(106)] })), base, 'nor a menu placed over the message box');
  assert.equal(viewOn(page({ blocks: [block(28, { position: 'fixed' }), block(106)] })), base, 'nor a button placed over it');
});

test('the button to the latest message counts the same hidden or shown, and nothing on a page without one', () => {
  assert.equal(viewOn(page({ shown: true })), viewOn(page({ shown: false })));
  assert.equal(viewOn(page({ jump: null })), 799 - 106);
  assert.equal(viewOn(page({ blocks: [], jump: null })), 799, 'a page with nothing under its card');
  /* A button whose height is its content box's: that height and its padding. */
  assert.equal(viewOn(page({ jump: { ...JUMP, height: '20px', boxSizing: 'content-box' } })), 667);
});

test('the button counts its height inside its edge from its style, and a box with no height in its style is nothing', () => {
  const win = { getComputedStyle: (e) => e.own };
  assert.equal(C.jumpOf({ own: JUMP }, win), 26);
  assert.equal(C.jumpOf({ hidden: true, clientHeight: 0, own: JUMP }, win), 26, 'hidden as shown');
  assert.equal(C.jumpOf(null, win), 0);
  assert.equal(C.jumpOf({ own: JUMP }, null), 0);
  assert.equal(C.innerOf(JUMP), 26);
  assert.equal(C.innerOf({ ...JUMP, height: 'auto' }), 0);
  assert.equal(C.innerOf({ height: '28px', boxSizing: 'content-box', paddingTop: '', paddingBottom: '' }), 28);
  assert.equal(C.innerOf({ height: '1px', boxSizing: 'border-box', borderTopWidth: '1px', borderBottomWidth: '1px' }), 0);
});

test('the page\'s button to the latest message is 28px high with a 1px edge, as the panel\'s', () => {
  const css = chatText.style().replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector) => {
    const m = css.match(new RegExp(`(?:^|\\})\\s*${selector.replace(/[#[\]().]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
    return m ? m[1] : '';
  };
  assert.match(rule('body #toBottom'), /(^|;)\s*height:\s*28px\s*;/);
  assert.match(rule('#toBottom'), /(^|;)\s*border:\s*1px solid\b/);
  /* The ids that viewNow reads are those of the page. */
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
  for (const id of ['log', 'bottom', 'toBottom']) assert.ok(html.includes(`id="${id}"`), id);
});
