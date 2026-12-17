// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The goal bar of a Codex conversation (media/goal-bar.js) and Work locally under it (media/codex-chrome.css) as
 * Codex's own panel draws them: the bar's words at 13px on a 20px line, its buttons' icons at 14px in 24px buttons;
 * the label kept whole and the objective cut short with the dot after it, and the figure after them in the same box,
 * so that a narrow bar shows the label alone; the figure the time Codex counted for a goal that is not active; the row
 * of Work locally further under the goal's row; and Work locally as its icon alone on a narrow page.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const GB = require('../../media/goal-bar');

const T0 = Date.parse('2026-12-01T10:00:00Z');

function fakeDoc() {
  const byId = new Map();
  const make = (tag) => ({
    tagName: tag.toUpperCase(), children: [], parent: null, attrs: {}, dataset: {}, listeners: {}, hidden: false, disabled: false, title: '', className: '', type: '',
    _text: '',
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; },
    set id(v) { byId.set(v, this); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    append(...xs) { for (const x of xs) this.appendChild(x); },
    appendChild(x) { if (x && typeof x === 'object') x.parent = this; this.children.push(x); return x; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    closest() { return null; },
  });
  return { head: make('head'), documentElement: make('html'), createElement: make, getElementById: (id) => byId.get(id) || null };
}

const styleOf = () => {
  const doc = fakeDoc();
  GB.ensureStyle(doc);
  return doc.head.children[0].textContent;
};
const ruleOf = (css, selector) => {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  return css.slice(at, css.indexOf('}', at) + 1);
};

test("the bar's words are 13px on a 20px line, as on Codex's panel", () => {
  const bar = ruleOf(styleOf(), '.goal-bar');
  assert.match(bar, /font-size: 13px;/);
  assert.match(bar, /line-height: 20px;/);
});

test("the bar's buttons are 24px with 14px icons, as Codex's panel's", () => {
  const css = styleOf();
  const button = ruleOf(css, '.goal-bar button');
  assert.match(button, /width: 24px; height: 24px;/);
  assert.match(button, /font-size: 14px;/);
  assert.match(ruleOf(css, '.goal-bar button.codicon::before'), /font-size: 14px;/);
});

test('the label stays whole and the objective is cut short with the dot after it, the figure without one', () => {
  const css = styleOf();
  assert.match(ruleOf(css, '.goal-bar .goal-text > .goal-label'), /flex: none;/);
  const cut = ruleOf(css, '.goal-bar .goal-objective');
  for (const part of [/min-width: 0;/, /overflow: hidden;/, /text-overflow: ellipsis;/, /flex: 0 1 auto;/]) assert.match(cut, part);
  assert.match(ruleOf(css, '.goal-bar .goal-text'), /display: flex;/, 'the label and the objective each have a box of their own');
  const doc = fakeDoc();
  const bar = GB.create(doc, { now: () => T0 });
  bar.update({ status: 'blocked', objective: 'Keep the monthly totals right', timeUsedSeconds: 4, updatedAt: T0 - 85000, actions: ['resume', 'clear'] });
  const [, text] = bar.el.children;
  const [label, , objective, figure] = text.children;
  assert.strictEqual(label.textContent, 'Goal stalled');
  assert.strictEqual(objective.textContent, 'Keep the monthly totals right•', 'the dot goes in the box that is cut short');
  assert.strictEqual(objective.children[1].attrs['aria-hidden'], 'true');
  assert.strictEqual(figure.textContent.trim(), '4s', 'the figure has no dot of its own');
});

test('a goal that is not active shows the time Codex counted for it, not the time since it was set', () => {
  const g = { status: 'blocked', objective: 'x', timeUsedSeconds: 4, updatedAt: T0 - 85000, createdAt: T0 - 163000, actions: ['resume'] };
  assert.strictEqual(GB.barOf(g, T0).figure, '4s');
});

test("Work locally's row stands further under the goal's row, as on Codex's panel", () => {
  assert.match(ruleOf(styleOf(), '.goal-bar:not([hidden]) + .cx-where > .cx-where-btn'), /margin-top: 7px;/);
});

test('on a page no wider than 348px, where Codex\'s footer is no wider than 300px, Work locally shows its icon alone', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../media/codex-chrome.css'), 'utf8');
  const at = css.indexOf('@media (max-width: 348px) {\n  .cx-where-btn > span:not(.codicon) {');
  assert.ok(at >= 0, 'a rule for the narrow page');
  assert.match(css.slice(at, css.indexOf('}', at) + 1), /display: none;/);
});

test("the goal bar's buttons have the page's own hover box and the theme's list hover fill under the pointer, as on Codex's panel", () => {
  assert.match(ruleOf(styleOf(), '.goal-bar button:not(:disabled):hover'), /background: var\(--vscode-list-hoverBackground\);/);
  const js = fs.readFileSync(path.join(__dirname, '../../media/codex-chrome.js'), 'utf8');
  assert.match(js, /closest\('\.goal-bar button\[data-goal\]'\)[\s\S]{0,200}tip\(b, \(\) => \[b\.getAttribute\('aria-label'\) \|\| words\], \{ around: true, side: 'top' \}\);/);
});
