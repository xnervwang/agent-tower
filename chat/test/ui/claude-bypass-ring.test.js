// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * "Switch to bypass permissions?" holds its answers as the Claude Code panel's dialogs do (media/claude-extras.js,
 * claude-extras.css, claude-look.css): the list of answers follows the dialog's words in the box instead of sitting in
 * the part that scrolls, so the ring round the answer with the focus, which stands out of the answer, is drawn whole in
 * the box's padding; in a view too low for the dialog the whole box scrolls, so no answer is out of reach.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const EXTRAS = read('claude-extras.css');
const LOOK = read('claude-look.css');

/* The declarations of the rule for exactly `sel` in `css` that starts a line, or null. */
function rule(css, sel) {
  const m = new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}
/* The value `prop` has in the rule for `sel`, or null. */
function value(css, sel, prop) {
  const body = rule(css, sel);
  const m = body && new RegExp(`(?:^|\\n)\\s*${prop}: ([^;]+);`).exec(body);
  return m ? m[1].trim() : null;
}
const px = (v) => {
  assert.match(String(v), /^-?\d+(\.\d+)?px$/, `a length in px: ${v}`);
  return parseFloat(v);
};

/* Just enough of a page for the dialog to open on. */
function makeDocument() {
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get textContent() { return this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    appendChild(n) { this.append(n); return n; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    all(match, out = []) { for (const c of this.childNodes) { if (match(c)) out.push(c); c.all(match, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener() {},
    removeEventListener() {},
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

/* Opens the question on a page of its own; `fn` gets the dialog box. */
function withQuestion(fn) {
  const was = global.document;
  const doc = makeDocument();
  global.document = doc;
  try {
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const icon = (name) => el('i', `codicon codicon-${name}`);
    const tools = el('div');
    const spacer = el('span', 'spacer');
    tools.append(spacer, el('button', 'tool-btn'));
    const dock = el('div');
    const form = el('form');
    dock.append(form);
    doc.body.append(dock);
    doc.body.dataset.cwd = '/w';
    const cl = X.create({ api: { postMessage() {} }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn: el('button'), now: () => 0,
      mode: () => 'acceptEdits', openLink() {}, notice() {} });
    cl.onMessage({ type: 'claudeAuto', auto: { bypassSwitch: { pauseDays: 7, choices: [
      { id: 'auto', label: 'Switch to auto mode', mode: 'auto' },
      { id: 'stay', label: 'Stay in accept edits mode' },
      { id: 'bypass_now', label: 'Use bypass permissions for 7 days', mode: 'bypassPermissions' },
    ] } } });
    assert.equal(cl.askBypassSwitch(false), true, 'the question asked');
    const cover = doc.body.childNodes.find((n) => n.classList.contains('cl-switch-cover'));
    assert.ok(cover, 'over the page');
    fn(cover.childNodes[0], doc);
  } finally {
    global.document = was;
  }
}

test('the answers follow the words in the box, not in the part that scrolls', () => {
  withQuestion((box, doc) => {
    assert.ok(box.classList.contains('cl-switch-box'));
    const kids = box.childNodes.map((n) => n.className);
    assert.deepEqual(kids, ['cl-dialog-head', 'cl-dialog-content', 'cl-switch-choices'], 'head, words, then the answers');
    const content = box.childNodes[1];
    assert.equal(content.querySelectorAll('button').length, 0, 'no answer in the part that scrolls');
    assert.deepEqual(content.childNodes.map((n) => n.className), ['cl-dialog-message'], 'only the words in it');
    const list = box.childNodes[2];
    assert.deepEqual(list.childNodes.map((b) => b.dataset.answer), ['auto', 'stay', 'bypass_now']);
    assert.equal(doc.activeElement, list.childNodes[1], 'Stay is lit first');
  });
});

test('the box scrolls as a whole in a low view; its words neither scroll nor give way', () => {
  assert.equal(value(EXTRAS, '.cl-dialog-content', 'overflow'), 'auto', 'the other dialogs keep their part that scrolls');
  assert.equal(value(EXTRAS, '.cl-dialog-box', 'overflow'), 'hidden');
  assert.equal(value(EXTRAS, '.cl-dialog-box.cl-switch-box', 'overflow-y'), 'auto', 'the bypass question scrolls as a whole');
  assert.equal(value(EXTRAS, '.cl-switch-box > .cl-dialog-content', 'overflow'), 'visible');
  assert.equal(value(EXTRAS, '.cl-switch-box > .cl-dialog-content', 'flex'), 'none', 'the words keep their height, so the box overflows and scrolls');
  assert.equal(value(EXTRAS, '.cl-dialog-box', 'display'), 'flex');
  assert.equal(value(EXTRAS, '.cl-dialog-box', 'flex-direction'), 'column');
  assert.deepEqual(['gap', 'margin-top'].map((p) => value(EXTRAS, '.cl-switch-choices', p)), ['8px', '16px'], '16px under the words, 8px apart, as before');
});

test("the ring round the lit answer, 1px out and at most 2px wide, stands inside the box's padding at both sides", () => {
  const page = 'body:not([data-agent="Codex"])';
  const answer = `${page} .cl-cover :is(.cl-export-actions, .cl-switch-choices) > button`;
  assert.equal(value(LOOK, `${answer}:focus`, 'outline'), '1px solid var(--cc-theme-accent)');
  const offset = px(value(LOOK, `${answer}:focus`, 'outline-offset'));
  const wide = px(value(LOOK, `body.vscode-high-contrast:not([data-agent="Codex"]) .cl-cover :is(.cl-export-actions, .cl-switch-choices) > button:focus-visible`, 'outline-width'));
  const reach = offset + Math.max(1, wide);
  assert.equal(reach, 3, 'the ring reaches 3px out of the answer');
  const [top, right, bottom, left] = value(EXTRAS, `${page} .cl-cover > .cl-dialog-box`, 'padding').split(/\s+/).map(px);
  assert.ok(left >= reach, `${left}px of padding at the left`);
  assert.ok(right >= reach, `${right}px of padding at the right, inside the room kept for the scroll bar`);
  assert.ok(bottom >= reach && top >= reach, 'and room under the last answer');
  assert.equal(value(EXTRAS, '.cl-switch-choices', 'overflow'), null, 'the list cuts nothing off');
});

test("in a view too low for it the box scrolls as the panel's dialog does: a scroll bar's room kept, the answer reached kept clear of the edge", () => {
  const box = 'body:not([data-agent="Codex"]) .cl-cover > .cl-dialog-box.cl-switch-box';
  assert.equal(value(EXTRAS, box, 'scrollbar-gutter'), 'stable', 'the room for the scroll bar kept whether or not it shows');
  assert.equal(value(EXTRAS, box, 'scrollbar-color'), 'auto', 'so that the 8px bar of its own is drawn, not one the page sets');
  assert.equal(value(EXTRAS, `${box}::-webkit-scrollbar`, 'width'), '8px');
  const kept = px(value(EXTRAS, 'body:not([data-agent="Codex"]) .cl-cover > .cl-dialog-box > :not(.cl-dialog-head, .cl-subcover)', 'margin-right'));
  assert.equal(value(EXTRAS, `${box} > :not(.cl-dialog-head)`, 'margin-right'), '0', 'the bar\'s room in place of the 8px the other dialogs\' parts keep');
  assert.equal(kept, px(value(EXTRAS, `${box}::-webkit-scrollbar`, 'width')), 'so the answers are as wide as in the other dialogs');
  const pad = value(EXTRAS, box, 'scroll-padding-block');
  assert.equal(pad, '20px', 'an answer reached with the keys stops 20px from the top or the foot');
  const reach = 1 + 2;
  assert.ok(px(pad) >= reach, 'clear of its ring');
  assert.deepEqual(['border', 'border-radius', 'background-clip', 'min-height'].map((p) => value(EXTRAS, `${box}::-webkit-scrollbar-thumb`, p)),
    ['2px solid transparent', '4px', 'padding-box', '24px'], 'its thumb 4px wide inside the 8px, with round ends');
});

test("the Feedback dialog keeps its buttons in the part that scrolls, with the panel's room there for the ring, and nothing moves", () => {
  const page = 'body:not([data-agent="Codex"])';
  const part = `${page} .cl-cover > .cl-dialog-box > .cl-dialog-content:has(> .cl-feedback-actions)`;
  assert.match(read('claude-extras.js'), /const acts = el\('div', 'cl-feedback-actions'\);[\s\S]{0,400}out\.push\(acts\);\n {6}dialog\.content\.replaceChildren\(\.\.\.out\);/,
    'its buttons are drawn in the part that scrolls');
  const pad = value(EXTRAS, part, 'padding');
  assert.equal(pad, '0 8px 4px', '8px at its sides and 4px under its last line');
  const [padTop, padSide, padBottom] = pad.split(' ').map((v) => (v === '0' ? 0 : px(v)));
  assert.equal(padTop, 0);
  const len = (v) => (v === '0' ? 0 : px(v));
  const [left, right, bottom] = ['margin-left', 'margin-right', 'margin-bottom'].map((p) => len(value(EXTRAS, part, p)));
  assert.equal(value(EXTRAS, part, 'margin'), null, 'the 3px over it, under the title, left as it is');
  assert.equal(value(LOOK, `${page} .cl-cover > .cl-dialog-box > .cl-dialog-head + *`, 'margin-top'), '3px');
  const kept = px(value(EXTRAS, `${page} .cl-cover > .cl-dialog-box > :not(.cl-dialog-head, .cl-subcover)`, 'margin-right'));
  assert.equal(right + padSide, kept, 'what is in it ends where it did at the right, its padding in place of the margin the other dialogs keep');
  assert.equal(left + padSide, 0, 'and at the left');
  assert.equal(bottom + padBottom, 0, 'and under it');
  const offset = px(value(LOOK, 'body:not([data-agent="Codex"]) .cl-cover :is(.cl-export-actions, .cl-switch-choices) > button:focus', 'outline-offset'));
  const reach = offset + 2;
  assert.ok(padSide >= reach && padBottom >= reach, `room for a ring ${offset}px out and up to 2px wide at the right and under the buttons`);
});
