// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A request card's change on a Claude Code or OpenCode page breaks its long words as a call row's does, at the
 * characters a row of the card's own box holds, as the Claude Code panel's card and call row share one rule
 * (media/claude-diff-fold.js cardDressOf, wired in media/chat.js drawChange for a box of cc-card).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/claude-diff-fold.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const LINE = "    const page = await fetch('https://example.com/api/v2/items/list?page=1&size=20', options);";

class Text { constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); } get textContent() { return this.nodeValue; } }
class El {
  constructor(tag) {
    Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], parentNode: null, attrs: {} });
    this.style = { setProperty: () => {} };
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get classList() { return { contains: (c) => this.className.split(/\s+/).includes(c) }; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
  append(...xs) { for (const x of xs) { x.parentNode = this; this.childNodes.push(x); } }
  appendChild(x) { this.append(x); return x; }
  insertBefore(x, ref) { x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
  removeChild(x) { this.childNodes.splice(this.childNodes.indexOf(x), 1); x.parentNode = null; return x; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
}
const doc = { createElement: (tag) => new El(tag), createTextNode: (v) => new Text(v), body: null };
const win = { document: doc, navigator: { userAgent: 'Linux' }, getComputedStyle: () => ({ fontSize: '13px', getPropertyValue: () => '' }) };
const all = (n) => n.children.flatMap((c) => [c, ...all(c)]);
const wbrs = (n) => all(n).filter((c) => c.tagName === 'WBR').length;
const drawn = (width, notApplied = false) => {
  const DF = F.folds(win);
  const change = { kind: 'edit', path: 'src/page.js', rows: [{ k: '+', t: LINE, n: 1 }] };
  const s = new El('span');
  s.className = 'diff-text';
  s.append(new Text(LINE));
  DF.cardDressOf({ clientWidth: width }, change, null, notApplied)(change.rows)(0, s);
  return { s, longest: F.longestOf(width, 13 * 0.85) };
};

test('a narrow card breaks a long word where a call row of its width would', () => {
  const { s, longest } = drawn(265);
  assert.equal(longest, 25, '(265 - 98) / 6.63');
  assert.ok(wbrs(s) > 0, 'breaks at its punctuation');
  assert.equal(s.textContent, LINE, 'its text unchanged');
});

test('a card too narrow to reckon, or not laid out, breaks none', () => {
  assert.equal(wbrs(drawn(0).s), 0);
  assert.equal(wbrs(drawn(200).s), 0, 'under 20 whole characters');
});

test('the page dresses a card\'s lines only where the fold does not hold the box', () => {
  assert.match(PAGE, /else if \(!kept && typeof DF !== 'undefined' && DF && DF\.cardDressOf && box\.classList && box\.classList\.contains\('cc-card'\)\)/);
  assert.match(PAGE, /entry\.cardDiff\.classList\.toggle\('not-applied', !!file && file\.notApplied\);\n\s+entry\.cardDiff\.classList\.toggle\('cc-card', !!file\);\n\s+if \(entry\.change !== shown\)/,
    'a card says whether its change is applied before it is drawn');
});
