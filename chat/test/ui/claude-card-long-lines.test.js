// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The long lines of a file's change on Claude Code's request card, as the Claude Code panel's new look draws them
 * (media/claude-box-cap.js lines, cutRemoved, fits; media/claude-box-cap.css; the wiring in media/chat.js): a removed
 * line over 200 characters with a line across from it is cut to 120 of them, "… N more characters" after it, and a note
 * over the box says "Long lines are cut here." with Open in editor; a change of 9 lines at most whose lines all fit in the
 * view is not cut and its box holds 20 of the chat's lines; every line wraps onto rows 2 columns past its indent.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../../media/claude-box-cap.js');
const L = require('../../media/claude-line-cut.js');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body:not([data-agent="Codex"])';
/* A request card's change is held so on every page (claude-box-cap.css). */
const CARD = 'body[data-agent] .permission:not(.settled)';

/* An edit of one line 271 characters long, the line across it 271 too, differing at one word in its middle. */
const HEAD = `const message = "${'word '.repeat(30)}`;
const TAIL = `" + tail("${'first part '.repeat(8)}");`;
const BEFORE = `${HEAD}one${TAIL}`;
const AFTER = `${HEAD}two${TAIL}`;
const edit = () => ({ kind: 'edit', rows: [{ k: ' ', t: 'a = 1' }, { k: '-', t: BEFORE }, { k: '+', t: AFTER }, { k: ' ', t: 'b = 2' }] });
const VIEW = (width, height = 1000, chat = 13, code = 0) => ({ width, height, chat, code });

test('a removed line over 200 characters with a line across from it is cut to 120 as a call row cuts, the line added not', () => {
  const change = edit();
  const { rows, shortened } = B.cutRemoved(change.rows);
  assert.equal(shortened, true);
  const copy = { ...change.rows[1] };
  L.cutTo([copy], () => change.rows[2], B.CUT_TO);
  assert.deepEqual([rows[1].t, rows[1].cut], [copy.t, copy.cut], 'claude-line-cut.js cutTo, against the line across, to 120');
  assert.ok(rows[1].t.length <= 120 && rows[1].cut[0] > 0 && rows[1].cut[1] > 0, 'cut off its start and its end around where the two differ');
  assert.equal(L.endWords(rows[1].cut), `… ${rows[1].cut[1]} more characters`, 'the two end alike: no ", with changes"');
  assert.equal(rows[2], change.rows[2], 'the line added stays whole');
  assert.equal(rows[0], change.rows[0]);
  assert.deepEqual(change.rows.map((r) => r.t), ['a = 1', BEFORE, AFTER, 'b = 2'], 'the change itself is left as it is');
  assert.deepEqual([B.CUT_OVER, B.CUT_TO], [200, 120]);
});

test('only a removed line that has a line across and is itself over 200 characters is cut', () => {
  const long = 'x'.repeat(250);
  const none = (rows) => B.cutRemoved(rows);
  const alone = none([{ k: '-', t: long }, { k: ' ', t: 'y' }]);
  assert.deepEqual([alone.shortened, alone.rows[0].t.length], [false, 250], 'no line across');
  const same = none([{ k: ' ', t: long }, { k: '-', t: 'a' }, { k: '+', t: 'b' }]);
  assert.equal(same.shortened, false, 'an unchanged line');
  const added = none([{ k: '-', t: 'x = 1' }, { k: '+', t: `x = ${long}` }]);
  assert.deepEqual([added.shortened, added.rows[1].t.length], [false, 254], 'a long line added across a short one removed');
  const edge = none([{ k: '-', t: 'y'.repeat(200) }, { k: '+', t: 'z'.repeat(400) }]);
  assert.equal(edge.shortened, false, '200 characters are not over 200');
  const over = none([{ k: '-', t: 'y'.repeat(201) }, { k: '+', t: 'z'.repeat(201) }]);
  assert.deepEqual([over.shortened, over.rows[0].t.length, over.rows[1].t.length], [true, 120, 201]);
});

test('a few lines that would be cut but all fit in the view are not cut, as the panel reckons it', () => {
  const rows = edit().rows;
  /* 393px: (333 − 98) / (11.05 × .6) = 35.4 characters a row, 8 + 8 + 2 = 18 rows; 18 × 1.5 × 11.05 + 14 = 312.4 over
     the 260 + 24.05 of a 1000px view. 600px: 432 / 6.63 = 65.2, 5 + 5 + 2 = 12 rows, 212.9 under it. */
  assert.equal(B.fits(rows, VIEW(393)), false);
  assert.equal(B.fits(rows, VIEW(600)), true);
  assert.equal(B.fits(rows, VIEW(5000)), true);
  /* 932px at most: 125.8 characters a row, 8 + 8 rows of 1,000 and 2 more; at 4,940px it would be 2 + 2. */
  const over = [{ k: ' ', t: 'a' }, { k: '-', t: 'p'.repeat(1000) }, { k: '+', t: 'q'.repeat(1000) }, { k: ' ', t: 'b' }];
  assert.equal(B.fits(over, VIEW(5000)), false, 'the column 932px wide at most');
  assert.equal(B.fits(rows, VIEW(600, 599)), false, 'a view under 600px high (46.15 of 13px lines)');
  assert.equal(B.fits(rows, VIEW(600, 600)), true);
  assert.equal(B.fits(rows, VIEW(600, 620, 13)), true, 'the box\'s room is 40% of the view when that is under 20 lines');
  assert.equal(B.fits(rows, VIEW(600, 500, 10)), true, 'its lines and height counted in the chat\'s size');
  assert.equal(B.fits(rows, VIEW(600, 1000, 13, 18)), false, 'a size chosen for the code takes the place of .85 of the chat\'s');
  /* 393px: 201 characters take 6 rows of 35.4 each, 12 in all, under the room; as 402 columns, 12 rows each, 24, over it. */
  const wide = [{ k: '-', t: '名'.repeat(201) }, { k: '+', t: '字'.repeat(201) }];
  assert.equal(B.fits(wide, VIEW(393)), false, 'a character of a wide script counts as two');
  assert.equal(B.fits([{ k: '-', t: 'y'.repeat(201) }, { k: '+', t: 'z'.repeat(201) }], VIEW(393)), true);
});

test('only a change with a line to cut, none cut yet and 9 lines at most can fit', () => {
  const rows = edit().rows;
  assert.equal(B.fits([{ k: '-', t: 'short' }, { k: '+', t: 'short too' }], VIEW(900)), false, 'nothing to cut');
  assert.equal(B.fits([{ ...rows[1], cut: [0, 3] }, rows[2]], VIEW(900)), false, 'a line cut already');
  const ten = [...rows, ...Array.from({ length: 6 }, (_, i) => ({ k: ' ', t: `c${i}` }))];
  assert.equal(ten.length, 10);
  assert.equal(B.fits(ten, VIEW(900)), false, '10 lines');
  assert.equal(B.fits(ten.slice(0, 9), VIEW(900)), true, '9 lines');
  const gap = [...ten.slice(0, 9), { k: '~', count: 4 }];
  assert.equal(B.fits(gap, VIEW(900)), true, 'a count of lines left out is no line');
  const fit = B.cardLines(edit(), VIEW(600));
  assert.deepEqual([fit.fit, fit.shortened, fit.rows === edit().rows], [true, false, false]);
  const cut = B.cardLines(edit(), VIEW(393));
  assert.deepEqual([cut.fit, cut.shortened, !!cut.rows[1].cut], [false, true, true]);
  assert.deepEqual(B.cardLines(null, VIEW(600)), { rows: [], shortened: false, fit: false });
});

/* ---------- the page: a stand-in DOM ---------- */

function standIn({ width = 393, height = 1000 } = {}) {
  const listeners = {};
  const win = { innerWidth: width, innerHeight: height,
    addEventListener: (k, fn) => { (listeners[k] = listeners[k] || []).push(fn); },
    removeEventListener: (k, fn) => { listeners[k] = (listeners[k] || []).filter((f) => f !== fn); },
    getComputedStyle: () => ({ getPropertyValue: (k) => (k === '--vscode-chat-font-size' ? '13px' : '') }) };
  const doc = { defaultView: win };
  class Text {
    constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
    get textContent() { return this.nodeValue; }
    cloneNode() { return new Text(this.nodeValue); }
  }
  class El {
    constructor(tag) {
      Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], attrs: {}, on: {}, parentNode: null, type: '', vars: {}, hidden: false });
      this.style = { setProperty: (k, v) => { this.vars[k] = String(v); }, getPropertyValue: (k) => this.vars[k] || '', removeProperty: (k) => { delete this.vars[k]; } };
    }
    get ownerDocument() { return doc; }
    get isConnected() { let e = this; while (e.parentNode) e = e.parentNode; return e === doc.body; }
    get parentElement() { return this.parentNode; }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get nextElementSibling() { const p = this.parentNode; if (!p) return null; const k = p.children; return k[k.indexOf(this) + 1] || null; }
    get classList() { return { contains: (c) => this.className.split(/\s+/).includes(c) }; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
    append(...xs) { for (const x of xs) { if (x.parentNode) x.parentNode.removeChild(x); x.parentNode = this; this.childNodes.push(x); } }
    appendChild(x) { this.append(x); return x; }
    replaceChildren(...xs) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...xs); }
    insertBefore(x, ref) { if (x.parentNode) x.parentNode.removeChild(x); x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
    removeChild(x) { this.childNodes.splice(this.childNodes.indexOf(x), 1); x.parentNode = null; return x; }
    before(x) { this.parentNode.insertBefore(x, this); }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    hasAttribute(k) { return k in this.attrs; }
    addEventListener(k, fn) { (this.on[k] = this.on[k] || []).push(fn); }
    click() { for (const fn of this.on.click || []) fn({ target: this, stopPropagation() {} }); }
    cloneNode(deep) {
      const c = new El(this.tagName.toLowerCase());
      Object.assign(c, { className: this.className, attrs: { ...this.attrs }, vars: { ...this.vars } });
      if (deep) c.append(...this.childNodes.map((n) => n.cloneNode(true)));
      return c;
    }
    querySelector(sel) {
      const m = /^:scope > \.([\w-]+)$/.exec(sel);
      if (!m) throw new Error(`stand-in: ${sel}`);
      return this.children.find((c) => c.classList.contains(m[1])) || null;
    }
  }
  doc.createElement = (tag) => new El(tag);
  doc.createTextNode = (v) => new Text(v);
  doc.body = new El('body');
  const el = (tag, cls, text) => { const e = new El(tag); e.className = cls; if (text != null) e.textContent = text; return e; };
  /* The card with its folder line and its change's box, the change's rows drawn as media/chat.js drawChange draws them:
     each line's text painted whole, the removed line's word in a mark of its own. */
  const card = el('div', 'permission');
  const fileLine = el('div', 'cc-file-line');
  const fileNote = el('div', 'cc-file-note');
  fileNote.hidden = true;
  const box = el('div', 'tool-diff perm-diff cc-card');
  card.append(fileLine, fileNote, box);
  doc.body.append(card);
  const draw = (change) => {
    const list = el('div', 'diff-rows');
    for (const r of change.rows) {
      const row = el('div', `diff-row ${r.k === '+' ? 'd-add' : r.k === '-' ? 'd-del' : 'd-ctx'}`);
      const text = el('span', 'diff-text');
      const at = r.t.indexOf(r.k === '-' ? 'one' : 'two');
      if (r.k !== ' ' && at > 0) text.append(new Text(r.t.slice(0, at)), el('del', 'cc-word', r.t.slice(at, at + 3)), new Text(r.t.slice(at + 3)));
      else text.append(new Text(r.t));
      row.append(el('span', 'diff-sign', r.k === ' ' ? '' : r.k), text);
      list.append(row);
    }
    box.replaceChildren(list);
    return list;
  };
  const resize = (w, h) => { win.innerWidth = w; win.innerHeight = h; for (const fn of listeners.resize || []) fn(); };
  return { doc, win, card, box, fileNote, draw, resize, listeners };
}
const textsOf = (list) => list.children.map((row) => row.children[1].textContent);
const noteOf = (card) => card.children.find((c) => c.classList.contains('cc-cut-note')) || null;

test('on a narrow page the card cuts the removed line, says so over the box and offers Open in editor', () => {
  const s = standIn({ width: 393 });
  const change = edit();
  const list = s.draw(change);
  let opened = 0;
  B.lines(s.card, change, { doc: s.doc, open: () => () => { opened++; } });
  const cut = B.cutRemoved(change.rows).rows[1];
  assert.deepEqual(textsOf(list), ['a = 1', `… ${cut.t}… ${cut.cut[1]} more characters`, AFTER, 'b = 2']);
  const [front, ...rest] = list.children[1].children[1].children;
  assert.equal(front.className, 'diff-cut', '"… " for what is cut off its start');
  assert.equal(rest.at(-1).className, 'diff-cut diff-cut-end');
  assert.ok(rest.some((c) => c.className === 'cc-word' && c.textContent === 'one'), 'its marked word kept, as painted from the whole line');
  assert.equal(list.children[1].children[1].vars['--hang'], '0', 'each line hung 2 columns past its indent');
  assert.equal(s.box.getAttribute('data-preview'), null);
  const note = noteOf(s.card);
  assert.ok(note && !note.hidden);
  assert.equal(note.nextElementSibling, s.box, 'over the box, after the note of a review');
  assert.equal(s.card.children.indexOf(note), s.card.children.indexOf(s.fileNote) + 1);
  assert.equal(note.textContent, 'Long lines are cut here. Open in editor');
  const open = note.children[0];
  assert.deepEqual([open.tagName, open.className, open.type, open.hidden], ['BUTTON', 'cc-file-version cc-cut-open', 'button', false]);
  open.click();
  assert.equal(opened, 1, 'Open in editor opens the change');
  B.lines(s.card, change, { doc: s.doc, open: () => null });
  assert.equal(open.hidden, true, 'no Open in editor while the change cannot be opened');
  assert.equal(noteOf(s.card).textContent.startsWith('Long lines are cut here.'), true);
  assert.deepEqual(textsOf(list)[1], `… ${cut.t}… ${cut.cut[1]} more characters`, 'drawn once: the same drawing is not dressed again');
});

test('on a wide page the lines all fit: none is cut, no note, and the box holds 20 lines', () => {
  const s = standIn({ width: 600 });
  const change = edit();
  const list = s.draw(change);
  B.lines(s.card, change, { doc: s.doc, open: () => () => {} });
  assert.deepEqual(textsOf(list), ['a = 1', BEFORE, AFTER, 'b = 2']);
  assert.equal(s.box.getAttribute('data-preview'), 'long lines');
  assert.equal(noteOf(s.card), null);
});

test('as the window\'s size changes the card cuts the line or draws it whole again, from the text it was drawn with', () => {
  const s = standIn({ width: 600 });
  const change = edit();
  const list = s.draw(change);
  B.lines(s.card, change, { doc: s.doc, open: () => () => {} });
  s.resize(393, 1000);
  const cut = B.cutRemoved(change.rows).rows[1];
  assert.equal(textsOf(list)[1], `… ${cut.t}… ${cut.cut[1]} more characters`);
  assert.equal(s.box.getAttribute('data-preview'), null);
  assert.equal(noteOf(s.card).hidden, false);
  s.resize(600, 1000);
  assert.deepEqual(textsOf(list), ['a = 1', BEFORE, AFTER, 'b = 2'], 'whole again');
  assert.ok(list.children[1].children[1].children.some((c) => c.className === 'cc-word'), 'its mark kept');
  assert.equal(s.box.getAttribute('data-preview'), 'long lines');
  assert.equal(noteOf(s.card).hidden, true);
  s.resize(393, 1000);
  s.resize(394, 1000);
  assert.equal(textsOf(list)[1], `… ${cut.t}… ${cut.cut[1]} more characters`, 'cut once however often the size changes');
  const again = s.draw(change);
  B.lines(s.card, change, { doc: s.doc, open: () => () => {} });
  assert.equal(textsOf(again)[1], `… ${cut.t}… ${cut.cut[1]} more characters`, 'a new drawing is dressed in turn');
});

test('the card lets go of its lines once it shows no change, or is answered', () => {
  const s = standIn({ width: 393 });
  const change = edit();
  s.draw(change);
  B.lines(s.card, change, { doc: s.doc, open: () => () => {} });
  assert.equal(s.listeners.resize.length, 1);
  B.lines(s.card, null, { doc: s.doc });
  assert.equal(noteOf(s.card), null);
  assert.equal(s.listeners.resize.length, 0);
  const w = standIn({ width: 600 });
  w.draw(change);
  B.lines(w.card, change, { doc: w.doc, open: () => () => {} });
  w.box.hidden = true;
  B.lines(w.card, change, { doc: w.doc, open: () => () => {} });
  assert.deepEqual([w.box.getAttribute('data-preview'), w.listeners.resize.length], [null, 0], 'a box hidden');
  const a = standIn({ width: 393 });
  a.draw(change);
  B.lines(a.card, change, { doc: a.doc, open: () => () => {} });
  a.card.className = 'permission settled';
  B.paint(a.card, a.doc);
  assert.deepEqual([noteOf(a.card), a.listeners.resize.length], [null, 0], 'answered');
});

/* ---------- the style sheet and the wiring ---------- */

function rulesOf(css) {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl = {};
    for (const part of m[2].split(/;(?![^(]*\))/)) {
      const colon = part.indexOf(':');
      if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
    }
    for (const selector of m[1].split(/,(?![^(]*\))/).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
  }
  return out;
}
const sheet = (file) => rulesOf(fs.readFileSync(path.join(MEDIA, file), 'utf8'));
const declOf = (rules, selector) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));
const CAP = sheet('claude-box-cap.css');
const CUT = sheet('claude-line-cut.css');
const BOX = `${CARD} > .perm-diff.cc-card`;
const ROW = `${P} .tool-diff.cc-row`;

test('a box whose lines all fit holds 20 of the chat\'s lines, where a long change\'s holds 11', () => {
  const sel = `${CARD} > .perm-diff[data-preview="long lines"]`;
  assert.equal(declOf(CAP, sel)['--cap'], '20');
  const order = CAP.map((r) => r.selector);
  assert.ok(order.indexOf(sel) > order.indexOf(`${CARD} > .perm-diff[data-long]`), 'after the 11 of a long change');
  assert.match(declOf(CAP, `${CARD} > .perm-diff`)['max-height'], /var\(--cap, 13\.5\)/, 'the cap the box is held by');
});

test('the card\'s lines are laid out by the rules of a call row\'s', () => {
  for (const [card, row] of [[`${BOX} > .diff-rows`, `${ROW} > .diff-rows`], [`${BOX} .diff-text`, `${ROW} .diff-text`],
    [`${BOX} > .diff-rows.whole-file .diff-text`, `${ROW} > .diff-rows.whole-file .diff-text`], [`${BOX} .diff-indent`, `${ROW} .diff-indent`],
    [`${BOX} .diff-text.diff-padded`, `${ROW} .diff-text.diff-padded`], [`${BOX} .diff-cut`, `${ROW} .diff-cut`]]) {
    assert.deepEqual(declOf(CAP, card), declOf(CUT, row), card);
  }
  assert.deepEqual(declOf(CAP, `${BOX} .diff-text`).width, 'calc(round(down, 100% - (var(--digits) + 3) * 1ch, 1ch) + .5ch)');
  assert.deepEqual(declOf(CAP, `${BOX} .diff-text`)['padding-left'], 'calc((var(--hang, 0) + 2) * 1ch)');
  const { cursor, ...end } = declOf(CUT, `${ROW} .diff-cut-end`);
  assert.equal(cursor, 'pointer');
  assert.deepEqual(declOf(CAP, `${BOX} .diff-cut-end`), end, 'its end words open nothing on the card, as on the panel\'s');
});

test('a changed line on the card keeps its spaces where it wraps and has its cut words in the main ink, as the panel\'s box', () => {
  assert.equal(declOf(CAP, `${BOX} :is(.d-add, .d-del) > .diff-text`)['white-space'], 'break-spaces');
  assert.equal(declOf(CAP, `${BOX} :is(.d-add, .d-del) .diff-cut`).color, 'var(--cc-primary)');
  assert.equal(declOf(CUT, `${ROW} .diff-cut`).color, 'var(--cc-quiet)', 'the quiet ink elsewhere');
});

test('the note over the box and its button are the panel\'s notes on the card', () => {
  const NOTE = `${CARD} > .cc-file-note.cc-cut-note`;
  const OPEN = `${CARD} > .cc-cut-note > .cc-cut-open`;
  assert.deepEqual(declOf(CAP, NOTE), { flex: 'none', margin: '2px 0', color: 'var(--cc-ink-read)', 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)',
    'line-height': '1.5', 'overflow-wrap': 'anywhere' });
  const b = declOf(CAP, OPEN);
  assert.deepEqual([b.padding, b.border, b['border-radius'], b.background, b['box-shadow'], b.color, b.font, b['font-weight']],
    ['0 6px', 'none', '4px', 'var(--at-fill-control)', 'inset 0 0 0 1px var(--at-hairline-strong)', 'var(--cc-ink-read)', 'inherit', '500']);
  assert.equal(declOf(CAP, `${OPEN}::after`).inset, '-4px 0', 'found by the pointer 4px over and under it');
  assert.equal(declOf(CAP, `${OPEN}:hover`).background, 'var(--at-fill-hover)');
  assert.equal(declOf(CAP, `${OPEN}:focus-visible`)['outline-offset'], '-1px');
  assert.equal(declOf(CAP, `body.vscode-high-contrast[data-agent] .permission:not(.settled) > .cc-cut-note > .cc-cut-open:hover`)['box-shadow'],
    'inset 0 0 0 1px var(--at-accent)');
});

test('the page lays out the card\'s lines once its folder line is drawn and before the box is held', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  /* An OpenCode page draws its own file line there instead (paintOcFileLine), so the call may follow an else. */
  const file = src.search(/\n {8}(?:else )?paintFileCard\(entry, file\);/);
  const call = src.indexOf("if (RC && window.ClaudeBoxCap) window.ClaudeBoxCap.lines(entry.el, file ? shown : null, { doc: document, open: () => { const text = window.ClaudeBoxCap.proposedText(call && call.item ? call.item.input : null); return text ? () => api.postMessage({ type: 'openProposedChange', text }) : null; } });");
  const hold = src.indexOf("if (window.ClaudeBoxCap) window.ClaudeBoxCap.paint(entry.el, document);");
  assert.ok(file > 0 && call > file && hold > call, 'after the folder line and its note, before the box is held');
  assert.ok(call > src.indexOf('drawChange(entry.cardDiff, shown,'), 'after the change is drawn');
  assert.ok(at('claude-box-cap.js') > at('claude-line-cut.js') && at('claude-line-cut.js') > at('claude-card-diff.js'), 'after the scripts it cuts and pairs lines with');
});
