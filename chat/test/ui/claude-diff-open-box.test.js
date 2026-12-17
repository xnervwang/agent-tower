// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box of an edit's or a write's change on its call row, on a Claude Code or OpenCode page, opens that change as the
 * Claude Code panel's new look has its box do (media/claude-diff-fold.js opens, media/claude-line-cut.css, the wiring
 * in media/chat.js): while the row has Open diff the box is in the tab order and says what Enter does; a click anywhere
 * in it opens the change unless it is on a control in it, ends a selection in it or dragged the pointer more than 4px;
 * Enter or Space on the box itself opens it once; the words at the right of the buttons under the lines are not a
 * control of their own. With the focus from the keyboard the box has the focus ring 2px inside it, those words take the
 * read ink and the row's Open diff shows; in a high contrast theme its edge is dashed under the pointer.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/claude-diff-fold.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const ROW = `${P} .tool-diff.cc-row`;

/* An edit of one long line, cut in a box 265px wide, so that the button under its lines says Show more. */
const BEFORE = 'SUMMARY = "monthly grocery and household expense summary for the december statements of twenty twenty six, with every receipt"';
const AFTER = 'SUMMARY = "weekly grocery and household expense summary for the december statements of twenty twenty six, with every receipt"';
const edit = () => ({ kind: 'edit', rows: [{ k: '-', t: BEFORE, o: 1 }, { k: '+', t: AFTER, n: 1 }, { k: ' ', t: 'COUNT = 1', o: 2, n: 2 }] });
const short = () => ({ kind: 'edit', rows: [{ k: '-', t: 'a = 1', o: 1 }, { k: '+', t: 'a = 2', n: 1 }] });

/* ---------- a stand-in DOM whose events bubble and whose elements match the selectors the box uses ---------- */

function page(width = 265) {
  const selection = { isCollapsed: true, focusNode: null, cleared: 0, removeAllRanges() { this.isCollapsed = true; this.focusNode = null; this.cleared++; } };
  const doc = { activeElement: null, scrollingElement: { scrollTop: 0 }, getSelection: () => selection };
  class Text {
    constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
    get textContent() { return this.nodeValue; }
  }
  /* One selector of a list: a tag, a class, [attr] or [attr="value"], or a tag with [attr]. */
  const matchOne = (e, sel) => {
    const m = /^([a-z]*)(?:\.([\w-]+))?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/.exec(sel.trim());
    if (!m) throw new Error(`stand-in cannot match ${sel}`);
    const [, tag, cls, attr, value] = m;
    if (tag && e.tagName !== tag.toUpperCase()) return false;
    if (cls && !e.classList.contains(cls)) return false;
    if (attr && (e.getAttribute(attr) === null || (value !== undefined && e.getAttribute(attr) !== value))) return false;
    return true;
  };
  class El {
    constructor(tag) {
      Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], attrs: {}, dataset: {}, on: {}, parentNode: null, type: '', vars: {} });
      this.style = { setProperty: (k, v) => { this.vars[k] = v; }, getPropertyValue: (k) => this.vars[k] || '' };
    }
    get parentElement() { return this.parentNode; }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get classList() { return { contains: (c) => this.className.split(/\s+/).includes(c) }; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
    append(...xs) { for (const x of xs) { x.parentNode = this; this.childNodes.push(x); } }
    appendChild(x) { this.append(x); return x; }
    insertBefore(x, ref) { x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
    clear() { this.childNodes = []; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    contains(n) { for (let e = n; e; e = e.parentNode) if (e === this) return true; return false; }
    matches(sel) { return sel.split(',').some((s) => matchOne(this, s)); }
    closest(sel) { for (let e = this; e && e.nodeType === 1; e = e.parentNode) if (e.matches(sel)) return e; return null; }
    addEventListener(k, fn) { (this.on[k] = this.on[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    getBoundingClientRect() { return { top: 100 }; }
    scrollIntoView() {}
    querySelector(sel) {
      const [, a, b] = /^:scope > \.([\w-]+) > \.([\w-]+)$/.exec(sel);
      for (const c of this.children) if (c.classList.contains(a)) for (const d of c.children) if (d.classList.contains(b)) return d;
      return null;
    }
  }
  /* Dispatches event `type` at `target`, then up its ancestors till one stops it. What the event ended as. */
  const dispatch = (target, type, init = {}) => {
    const e = { type, target, detail: 1, clientX: 0, clientY: 0, repeat: false, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...init };
    for (let n = target; n && !e.stopped; n = n.parentNode) for (const fn of (n.on && n.on[type]) || []) fn(e);
    return e;
  };
  doc.createElement = (tag) => new El(tag);
  doc.createElementNS = (ns, tag) => new El(tag);
  doc.createTextNode = (v) => new Text(v);
  doc.body = new El('body');
  const win = { document: doc, innerWidth: 346, innerHeight: 900, navigator: { userAgent: 'Linux' },
    getComputedStyle: (e) => (e === doc.body ? { fontSize: '13px', getPropertyValue: () => '' } : { overflowY: 'visible' }) };
  const log = new El('div');
  const box = new El('div');
  box.className = 'tool-diff cc-row';
  box.clientWidth = width;
  log.append(box);
  return { doc, win, box, log, selection, dispatch, El };
}

/* Box `box` of page `pg` held, opening while `can()`, a line of text and its cut end, the buttons under them drawn as
   the page draws them. What it ran, the line and its cut end, and how many times it was drawn. */
function rowOf(pg, change = edit(), { can = () => true, label = 'Open diff' } = {}) {
  const DF = F.folds(pg.win);
  const ran = [];
  DF.hold(pg.box);
  DF.opens(pg.box, () => (can() ? { label, run: () => ran.push('open') } : null));
  const line = pg.doc.createElement('span');
  line.className = 'diff-text';
  line.append(pg.doc.createTextNode(BEFORE.slice(0, 74)));
  const cutEnd = pg.doc.createElement('span');
  cutEnd.className = 'diff-cut diff-cut-end';
  line.append(cutEnd);
  const rows = pg.doc.createElement('div');
  rows.className = 'diff-rows';
  rows.append(line);
  let draws = 0;
  const draw = () => { draws++; pg.box.clear(); const kept = DF.fold(pg.box, change, false, false); pg.box.append(rows); DF.foot(pg.box, kept, draw); };
  draw();
  const foot = () => pg.box.children.find((c) => c.classList.contains('diff-foot')) || null;
  return { DF, ran, line, cutEnd, foot, draws: () => draws };
}

test('the box is in the tab order and says what Enter does while its row can open the change, and neither once it cannot', () => {
  const pg = page();
  let can = true;
  const r = rowOf(pg, edit(), { can: () => can });
  assert.equal(pg.box.getAttribute('tabindex'), '0');
  assert.equal(pg.box.getAttribute('aria-description'), 'Press Enter to open the diff.', 'the panel\'s words for an edit\'s or a write\'s change');
  can = false;
  r.DF.recheck(pg.box);
  assert.deepEqual([pg.box.getAttribute('tabindex'), pg.box.getAttribute('aria-description')], [null, null]);
  can = true;
  r.DF.recheck(pg.box);
  assert.equal(pg.box.getAttribute('tabindex'), '0', 'and again once it can');

  const text = page();
  rowOf(text, short(), { label: 'Open in editor' });
  assert.equal(text.box.getAttribute('aria-description'), 'Press Enter to open the full text in an editor tab', 'a whole file\'s text opens in an editor');
  assert.equal(text.box.getAttribute('tabindex'), '0', 'a box with no buttons under its lines too');

  const none = page();
  const DF = F.folds(none.win);
  DF.hold(none.box);
  assert.equal(none.box.getAttribute('tabindex'), null, 'a box nothing opens is no stop of the tab order');
  assert.deepEqual(F.OPEN_HINTS, { 'Open diff': 'Press Enter to open the diff.', 'Open in editor': 'Press Enter to open the full text in an editor tab' });
});

test('a click anywhere in the box opens the change, on its lines, its cut words, the words under them or its own room', () => {
  const pg = page();
  const r = rowOf(pg);
  const words = r.foot().children.find((c) => c.className === 'diff-foot-open');
  assert.deepEqual([words.tagName, words.getAttribute('aria-hidden'), words.textContent], ['SPAN', 'true', 'Open diff'], 'words, not a control of their own');
  for (const t of [r.line, r.cutEnd, words, r.foot(), pg.box]) pg.dispatch(t, 'click');
  assert.deepEqual(r.ran, ['open', 'open', 'open', 'open', 'open']);
  const e = pg.dispatch(r.line, 'click');
  assert.deepEqual([e.defaultPrevented, e.stopped], [false, false], 'the click goes on to the log as any other does');
});

test('a click on a control in the box does what the control does and does not open the change', () => {
  const pg = page();
  const r = rowOf(pg);
  const more = r.foot().children.find((c) => c.classList.contains('diff-fold-more'));
  assert.equal(more.textContent, 'Show more');
  pg.dispatch(more, 'click');
  assert.equal(r.draws(), 2, 'Show more drew the lines again');
  assert.deepEqual(r.ran, []);
  const inside = pg.doc.createElement('span');
  for (const [tag, attrs] of [['button', {}], ['div', { role: 'button' }], ['a', { href: '#x' }]]) {
    const c = pg.doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) c.setAttribute(k, v);
    c.append(inside);
    r.line.append(c);
    pg.dispatch(inside, 'click');
  }
  assert.deepEqual(r.ran, [], 'a button, a role="button" or a link, or what is in one');
  assert.equal(F.CONTROLS, 'button, [role="button"], a[href]');
  const outside = pg.doc.createElement('button');
  pg.log.append(outside);
  pg.dispatch(outside, 'click');
  assert.deepEqual(r.ran, [], 'nor a click outside the box');
});

test('a click that ends a selection in the box, or after dragging more than 4px, does not open the change', () => {
  const pg = page();
  const r = rowOf(pg);
  pg.selection.isCollapsed = false;
  pg.selection.focusNode = r.line.childNodes[0];
  pg.dispatch(r.line, 'click');
  assert.deepEqual(r.ran, [], 'text selected in the box');
  pg.selection.focusNode = pg.doc.createTextNode('elsewhere');
  pg.dispatch(r.line, 'click');
  assert.deepEqual(r.ran, ['open'], 'a selection that ends outside the box does not hold it back');
  pg.selection.removeAllRanges();

  pg.dispatch(r.line, 'mousedown', { clientX: 10, clientY: 10 });
  pg.dispatch(r.line, 'click', { clientX: 13, clientY: 13 });
  assert.equal(r.ran.length, 1, 'moved 4.24px');
  pg.dispatch(r.line, 'mousedown', { clientX: 10, clientY: 10 });
  pg.dispatch(r.line, 'click', { clientX: 14, clientY: 10 });
  assert.equal(r.ran.length, 2, 'moved 4px');
  pg.dispatch(r.line, 'mousedown', { clientX: 10, clientY: 10 });
  pg.dispatch(pg.box, 'click', { detail: 0, clientX: 300, clientY: 300 });
  assert.equal(r.ran.length, 3, 'a click with no pointer behind it');
  assert.equal(F.DRAG, 4);

  const words = r.foot().children.find((c) => c.className === 'diff-foot-open');
  pg.selection.isCollapsed = false;
  pg.selection.focusNode = r.line.childNodes[0];
  pg.dispatch(words, 'mousedown', { clientX: 50, clientY: 50 });
  assert.deepEqual([pg.selection.cleared, pg.selection.isCollapsed], [2, true], 'a press on the words under the lines ends the selection');
  pg.dispatch(words, 'click', { clientX: 50, clientY: 50 });
  assert.equal(r.ran.length, 4, 'so that the click opens the change');
});

test('Enter or Space on the box itself opens the change once, a key held down no more, and leaves other keys and targets', () => {
  const pg = page();
  let can = true;
  const r = rowOf(pg, edit(), { can: () => can });
  const enter = pg.dispatch(pg.box, 'keydown', { key: 'Enter' });
  assert.deepEqual([r.ran.length, enter.defaultPrevented, enter.stopped], [1, true, true], 'no answer to a question picked by it, no page scrolled');
  const space = pg.dispatch(pg.box, 'keydown', { key: ' ' });
  assert.deepEqual([r.ran.length, space.defaultPrevented], [2, true]);
  const held = pg.dispatch(pg.box, 'keydown', { key: 'Enter', repeat: true });
  assert.deepEqual([r.ran.length, held.defaultPrevented], [2, true], 'held down: once');
  const tab = pg.dispatch(pg.box, 'keydown', { key: 'Tab' });
  assert.deepEqual([r.ran.length, tab.defaultPrevented, tab.stopped], [2, false, false]);
  const more = r.foot().children.find((c) => c.classList.contains('diff-fold-more'));
  const onButton = pg.dispatch(more, 'keydown', { key: 'Enter' });
  assert.deepEqual([r.ran.length, onButton.stopped], [2, false], 'Enter on a button in it is the button\'s');
  can = false;
  const off = pg.dispatch(pg.box, 'keydown', { key: 'Enter' });
  assert.deepEqual([r.ran.length, off.defaultPrevented, off.stopped], [2, false, false], 'a box that cannot open: nothing');
  pg.dispatch(r.line, 'click');
  assert.equal(r.ran.length, 2);
});

test('the words under the lines and the box\'s focus follow whether the row can open the change as it changes', () => {
  const pg = page();
  let can = false;
  const r = rowOf(pg, edit(), { can: () => can });
  assert.deepEqual(r.foot().children.map((c) => c.textContent), ['Show more']);
  assert.equal(pg.box.getAttribute('tabindex'), null);
  can = true;
  r.DF.recheck(pg.box);
  assert.equal(r.draws(), 2, 'drawn again with the words');
  assert.deepEqual(r.foot().children.map((c) => c.textContent), ['Show more', 'Open diff']);
  assert.equal(pg.box.getAttribute('tabindex'), '0');
  r.DF.recheck(pg.box);
  assert.equal(r.draws(), 2, 'not again while nothing changed');
});

/* ---------- the sheet and the wiring ---------- */

function rulesOf(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl = {};
    for (const part of m[2].split(';')) {
      const colon = part.indexOf(':');
      if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
    }
    for (const selector of m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
  }
  return out;
}
const CUT = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-line-cut.css'), 'utf8'));
const declOf = (selector) => Object.assign({}, ...CUT.filter((r) => r.selector === selector).map((r) => r.decl));

test('the box shows the pointer, the focus ring 2px inside it, and with that ring the read ink under its lines and the row\'s Open diff', () => {
  assert.deepEqual(declOf(`${ROW}[tabindex]`), { cursor: 'pointer' });
  assert.deepEqual(declOf(`${ROW}:focus-visible`), { outline: '1px solid var(--at-accent)', 'outline-offset': '-2px' }, 'the panel\'s --app-focus-outline');
  assert.deepEqual(declOf(`${HC} .tool-diff.cc-row:focus-visible`), { 'outline-width': '2px' }, '2px in a high contrast theme');
  assert.equal(declOf(`${ROW}:focus-visible > .diff-foot > .diff-foot-open`).color, 'var(--cc-primary)', 'the panel\'s --app-primary-foreground');
  assert.deepEqual(declOf(`${P} .tool:has(> .tool-body > .tool-diff.cc-row:focus-visible) > .tool-head > .tool-act.tool-open-diff:not([hidden])`), { opacity: '1', 'pointer-events': 'auto' });
  assert.equal(CUT.some((r) => /diff-foot-open:focus/.test(r.selector)), false, 'the words under the lines take no focus of their own');
  assert.deepEqual(declOf(`${HC} .tool > .tool-body:has(> .tool-diff.cc-row[tabindex]:hover:not(:focus-visible))`), { 'border-style': 'dashed' });
  assert.deepEqual(declOf(`${HC} .tool:not(.ef-failed) > .tool-body:has(> .tool-diff.cc-row[tabindex]:hover:not(:focus-visible))`), { 'border-color': 'var(--at-accent)' }, 'a failed call\'s box keeps its error edge');
});

test('the focus ring\'s colour is the panel\'s in each theme', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const accents = [...css.matchAll(/--at-accent:\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.ok(accents.includes('oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.64, l, 0.8) a b / var(--at-accent-alpha))'), 'dark');
  assert.ok(accents.includes('oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.4, l, 0.56) a b / var(--at-accent-alpha))'), 'light');
  assert.ok(accents.includes('var(--vscode-focusBorder)'), 'high contrast');
});

test('the page gives the box what the row\'s Open diff does while the row shows it, after that button is set', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.match(src, /if \(DF\) DF\.opens\(entry\.diffBox, \(\) => \(!entry\.diffAct\.hidden \? \{ label: entry\.diffAct\.getAttribute\('aria-label'\), run: \(\) => entry\.diffAct\.click\(\) \} : null\)\);/);
  assert.match(src, /if \(entry\.diffAct\) entry\.diffAct\.hidden = !P\.opensDiff\(item, AGENT\) && !\(HR && HR\.opensDiff\(item, card, AGENT\)\);\n\s*if \(entry\.diffAct && WO\) WO\.paint\(entry\.diffAct, item, \{ agent: AGENT, wf: WF \}\);\n\s*if \(DF\) DF\.recheck\(entry\.diffBox\);/,
    'checked again once the button is shown or hidden and named');
  assert.match(src, /entry\.diffAct\.setAttribute\('aria-label', 'Open diff'\);\n(?:\s*\/\*[^\n]*\*\/\n)?\s*entry\.diffAct\.tabIndex = -1;/, 'the row\'s own Open diff out of the tab order, the box in its place');
});
