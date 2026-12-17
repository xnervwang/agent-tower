// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The goal bar of a Codex conversation (media/goal-bar.js), drawn like the goal's row on Codex's own panel. Its target
 * and its buttons' icons are Codex's drawings at 14px, and so is the mark of Sent as goal under a message. The row's
 * spacing is Codex's (10px inside the edges, the target 8px before the words, 24px buttons 4px apart, 8px between the
 * words and the buttons), so its words get as much room as on Codex's panel at the same width. The figure sits after
 * the objective in the box that is cut short, and Work locally's row stays as far under the goal's as on Codex's.
 *
 * The numbers come from Codex's panel measured at 18 page widths from 262 to 786 in six themes: the panel's edges 21px
 * in from the page's, the goal's words starting at 54 and their box ending 120px before the page's right edge; the
 * target 14px at 32; the buttons' icons 14px, 28px apart, 5px inside their buttons; the panel's top edge 7px over the
 * label's; Sent as goal's mark 14px, 8px before its words.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const GB = require('../../media/goal-bar');
const ICONS = require(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'cx-icons.js'));

const T0 = Date.parse('2026-12-01T10:00:00Z');

function fakeDoc() {
  const byId = new Map();
  const make = (tag) => ({
    tagName: tag.toUpperCase(), children: [], parent: null, attrs: {}, dataset: {}, listeners: {}, hidden: false, disabled: false, title: '', className: '', type: '',
    innerHTML: '', _text: '',
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; },
    set id(v) { byId.set(v, this); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    append(...xs) { for (const x of xs) this.appendChild(x); },
    appendChild(x) { if (x && typeof x === 'object') x.parent = this; this.children.push(x); return x; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    closest(sel) { let e = this; while (e) { if (sel.startsWith('button') && e.tagName === 'BUTTON' && e.dataset.goal) return e; e = e.parent; } return null; },
  });
  return { head: make('head'), documentElement: make('html'), createElement: make, getElementById: (id) => byId.get(id) || null };
}

const styleOf = () => {
  const doc = fakeDoc();
  GB.ensureStyle(doc);
  return doc.head.children[0].textContent;
};
const ruleOf = (css, selector) => {
  const at = css.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  return css.slice(at + 1, css.indexOf('}', at) + 1);
};
/* The pixel length `rule` gives `prop`: one number, or a list of numbers for a shorthand. */
const px = (rule, prop) => {
  const m = new RegExp(`(?:^|[;{\\s])${prop}:\\s*([^;}]+)`).exec(rule);
  assert.ok(m, `${prop} in ${rule.slice(0, 40)}`);
  const vals = m[1].trim().split(/\s+/).map((v) => (v === '0' ? 0 : /^-?[\d.]+px$/.test(v) ? Number.parseFloat(v) : NaN));
  return vals.length === 1 ? vals[0] : vals;
};
const goal = (o = {}) => ({ status: 'active', objective: 'Ship the parser fix with its tests', timeUsedSeconds: 6, updatedAt: T0, actions: ['pause', 'clear'], ...o });
const buttonsOf = (bar) => bar.el.children[2].children.filter((c) => typeof c === 'object');

test("the bar's target and its buttons' icons are Codex's own drawings, at 14px", () => {
  const keys = { target: 'goalTarget', clear: 'goalClear', pause: 'goalPause', resume: 'goalResume', edit: 'goalEdit' };
  assert.deepStrictEqual(Object.keys(GB.MARKS).sort(), Object.keys(keys).sort());
  for (const [name, key] of Object.entries(keys)) {
    const got = ICONS.against(GB.MARKS[name], key);
    assert.ok(got.same, `${name} is Codex's ${key}: ${JSON.stringify(got)}`);
    assert.deepStrictEqual([got.width, got.height], ['14', '14'], `${name} at 14px`);
  }
  const css = styleOf();
  assert.match(ruleOf(css, '.goal-bar .goal-icon svg, .goal-bar button svg'), /width: 14px; height: 14px;/);
  const doc = fakeDoc();
  const asked = [];
  const bar = GB.create(doc, { now: () => T0, onAction: (a) => asked.push(a) });
  bar.update(goal());
  const head = bar.el.children[0];
  assert.deepStrictEqual([head.className, head.innerHTML, head.attrs['aria-hidden']], ['goal-icon', GB.MARKS.target, 'true'], 'the target, no codicon');
  assert.deepStrictEqual(buttonsOf(bar).map((b) => [b.dataset.goal, b.className, b.innerHTML === GB.MARKS[b.dataset.goal]]),
    [['clear', '', true], ['pause', '', true], ['edit', '', true]], 'an active goal: the trash, the pause in a ring and the pencil');
  bar.update(goal({ status: 'paused', actions: ['resume', 'clear'] }));
  assert.deepStrictEqual(buttonsOf(bar).map((b) => [b.dataset.goal, b.className, b.innerHTML === GB.MARKS[b.dataset.goal]]),
    [['clear', '', true], ['resume', '', true], ['edit', '', true]], 'a paused goal: the play in a ring');
  bar.el.children[2].listeners.click({ target: buttonsOf(bar)[1] });
  assert.deepStrictEqual(asked, ['resume']);
  assert.deepStrictEqual([buttonsOf(bar)[1].className, buttonsOf(bar)[1].innerHTML], ['codicon codicon-loading codicon-modifier-spin', ''], 'the one pressed turns');
  bar.done();
  assert.deepStrictEqual([buttonsOf(bar)[1].className, buttonsOf(bar)[1].innerHTML], ['', GB.MARKS.resume], 'and draws its icon again');
});

test("Sent as goal's mark under a message is Codex's target at 14px, 8px before its words", () => {
  const css = styleOf();
  const mark = ruleOf(css, '.sent-goal .codicon-target::before');
  assert.match(mark, /content: '';/, "the codicon's own glyph is not drawn");
  assert.match(mark, /background-color: currentColor;/);
  for (const prop of ['-webkit-mask', 'mask']) {
    const m = new RegExp(`(?:^|[;{\\s])${prop}: (url\\("[^"]*"\\)) center / 14px 14px no-repeat;`).exec(mark);
    assert.ok(m, `${prop} draws the mark at 14px`);
    const got = ICONS.against(ICONS.maskSvg(m[1]), 'goalTarget');
    assert.ok(got.same, `${prop}'s mark is Codex's target: ${JSON.stringify(got)}`);
  }
  assert.deepStrictEqual([px(mark, 'width'), px(mark, 'height')], [14, 14]);
  assert.deepStrictEqual([px(ruleOf(css, '.sent-goal .codicon-target'), 'width'), px(ruleOf(css, '.sent-goal .codicon-target'), 'height')], [14, 14]);
  assert.strictEqual(px(ruleOf(css, '.sent-goal'), 'gap'), 8, "Codex's gap between the mark and Sent as goal");
  assert.doesNotMatch(css, /\.sent-goal \.codicon \{/, 'no 12px codicon rule left for it');
});

test("the bar's spacing is Codex's, so its words get as much room as on Codex's panel at the same width", () => {
  const css = styleOf();
  const bar = ruleOf(css, '.goal-bar');
  const [padTop, padSide, padBottom = padTop] = [].concat(px(bar, 'padding'));
  const edge = 1;
  assert.match(bar, /border: 1px solid/);
  const iconW = px(ruleOf(css, '.goal-bar .goal-icon'), 'width');
  const gap = px(bar, 'gap');
  const button = ruleOf(css, '.goal-bar button');
  const [bw, bh] = [px(button, 'width'), px(button, 'height')];
  const between = px(ruleOf(css, '.goal-bar .goal-buttons'), 'gap');
  assert.deepStrictEqual([padSide, iconW, gap, bw, bh, between], [10, 14, 8, 24, 24, 4]);
  assert.strictEqual(edge + padSide + iconW + gap, 33, "from the panel's left edge to the words, as on Codex's panel (54 - 21)");
  assert.strictEqual(gap + 3 * bw + 2 * between + padSide + edge, 99, "from the end of the words' box to the panel's right edge (120 - 21)");
  assert.strictEqual(between + bw, 28, "the buttons' icons 28px apart");
  assert.strictEqual((bw - 14) / 2, 5, 'each icon 5px inside its button');
  assert.strictEqual(px(button, 'border-radius'), 10);
  const text = ruleOf(css, '.goal-bar .goal-text');
  const [textPad] = [].concat(px(text, 'padding'));
  assert.strictEqual(textPad + 20 + textPad, 28, "the words' box 28px high, the 20px line in it");
  assert.strictEqual(edge + padTop + textPad, 7, "the panel's top edge 7px over the label's top");
  assert.strictEqual(padTop + 28 + padBottom, 32, "the row 32px high, Codex's");
  assert.strictEqual(px(ruleOf(css, '.goal-bar .goal-objective'), 'margin-left'), 4, 'the objective 4px after the label');
  assert.strictEqual(px(ruleOf(css, '.goal-bar .goal-figure'), 'margin-left'), 6, 'the figure 6px after the objective');
});

test('the figure follows the objective in the words\' box, which is cut short, so a narrow bar cuts the figure off after the label', () => {
  const css = styleOf();
  const text = ruleOf(css, '.goal-bar .goal-text');
  for (const part of [/flex: 1 1 0;/, /min-width: 0;/, /display: flex;/, /overflow: hidden;/, /white-space: nowrap;/]) assert.match(text, part);
  assert.match(ruleOf(css, '.goal-bar .goal-text > .goal-label'), /flex: none;/);
  assert.match(ruleOf(css, '.goal-bar .goal-figure'), /flex: none;/);
  const doc = fakeDoc();
  const bar = GB.create(doc, { now: () => T0 });
  bar.update(goal({ status: 'blocked', timeUsedSeconds: 4, actions: ['resume', 'clear'] }));
  assert.deepStrictEqual(bar.el.children.map((c) => c.className), ['goal-icon', 'goal-text', 'goal-buttons']);
  const words = bar.el.children[1];
  const parts = words.children.filter((c) => typeof c === 'object');
  assert.deepStrictEqual(parts.map((c) => c.className), ['goal-label', 'goal-objective', 'goal-figure']);
  assert.deepStrictEqual(parts.map((c) => c.textContent.trim()), ['Goal stalled', 'Ship the parser fix with its tests•', '4s']);
});

test("Work locally's words stay as far under the goal's as on Codex's panel", () => {
  const css = styleOf();
  /* The goal's row is 32px high: Codex's 28px words' box with 2px over and 2px under. Work locally's button sits 7px
     down in its own row, so that its words keep Codex's distance under the goal's words. */
  assert.strictEqual(px(ruleOf(css, '.goal-bar:not([hidden]) + .cx-where > .cx-where-btn'), 'margin-top'), 7);
});
