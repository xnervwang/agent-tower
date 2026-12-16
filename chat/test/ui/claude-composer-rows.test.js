// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two rows of the message box of a Claude Code or OpenCode page (media/claude-composer-rows.css), spaced as the
 * Claude Code panel's new look spaces its own: the text 12px under the box's top edge and 10px over the row of buttons,
 * a row 41.5px high at the usual 13px; the row of buttons 1px under the text, 32px high with its 26px buttons. The @
 * marks and the placeholder sit where the text does, at its sides too, which are the panel's (composer-sides.test.js).
 * The rules win over chat.css's, and none reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-composer-rows.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PILL_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-model-pill.css'), 'utf8');
const RULES = css.rulesOf(CSS);
const CHAT_RULES = css.rulesOf(CHAT_CSS);
const of = (selector, rules = RULES) => css.of(rules, selector);

const P = 'body:not([data-agent="Codex"])';
const INPUT = `${P} #input`;
const MARKS = `${P} .input-marks`;
const HINT = `${P} #input:placeholder-shown + .input-hint`;
const TOOLS = `${P} #tools`;
/* The chat's text size the heights below are taken at, the usual one. */
const TEXT = 13;

test('the sheet comes after chat.css, and none of its rules reaches a Codex page', () => {
  assert.ok(at('claude-composer-rows.css') > at('chat.css'), 'the page loads it after chat.css');
  assert.deepEqual(RULES.map((r) => r.selector).filter((s) => !s.startsWith(P)), [], "every rule names a page that is not Codex's");
  assert.ok(!/@media/.test(CSS), 'no rule hides in an @media block');
});

test('the text 12px under the box\'s top edge and 10px over the buttons, the marks and the placeholder with it, at its sides too', () => {
  assert.equal(of(INPUT)['padding-top'], '12px');
  assert.equal(of(INPUT)['padding-bottom'], '10px');
  assert.equal(of(MARKS)['padding-top'], '12px', 'the layer that marks the files picked with @ laid out as the text is');
  assert.equal(of(MARKS)['padding-bottom'], '10px');
  assert.equal(of(HINT).top, of(INPUT)['padding-top'], 'the placeholder on the text\'s first line');
  /* The sides the panel's: the text and the marks 11px in at the left, the placeholder 11px in from either side. */
  assert.deepEqual([of(INPUT)['padding-left'], of(MARKS)['padding-left'], of(HINT).left, of(HINT).right], ['11px', '11px', '11px', '11px']);
  /* chat.css's line of 1.5 and its least height: a row of one line 41.5px high at 13px, as the panel's. */
  const base = of('#input', CHAT_RULES);
  assert.equal(base['line-height'], '1.5');
  assert.equal(base['min-height'], '40px');
  assert.equal(base['field-sizing'], 'content', 'as tall as its text');
  const row = 12 + 10 + TEXT * 1.5;
  assert.equal(row, 41.5);
  assert.ok(row >= parseFloat(base['min-height']), 'taller than the least height, which then plays no part');
});

test('the row of buttons 1px under the text, 32px high with its 26px buttons', () => {
  assert.equal(of(TOOLS)['padding-top'], '1px');
  assert.deepEqual(Object.keys(of(TOOLS)), ['padding-top'], 'only its top: its sides and foot stay chat.css\'s');
  assert.match(of('#tools', CHAT_RULES).padding, /^0 5px 5px$/, 'chat.css gives it 5px at its foot');
  assert.equal(of('.tool-btn', CHAT_RULES).height, '26px');
  assert.equal(css.of(css.rulesOf(PILL_CSS), `${P} #tools .model-pill #model`).height, '26px');
  assert.equal(1 + 26 + 5, 32);
});

test('the rules win over chat.css\'s for the text, the marks, the placeholder and the row of buttons', () => {
  const over = { [INPUT]: '#input', [MARKS]: '.input-marks', [TOOLS]: '#tools', [HINT]: HINT };
  for (const [mine, theirs] of Object.entries(over)) {
    assert.ok(CHAT_RULES.some((r) => r.selector === theirs), `chat.css has ${theirs}`);
    assert.ok(css.compare(css.specificity(mine), css.specificity(theirs)) >= 0, `${mine} as specific as ${theirs} at least, and later`);
  }
  assert.equal(of(HINT, CHAT_RULES).top, '10px', 'chat.css\'s placeholder rule, which this sheet\'s comes after');
});

test("a Codex page keeps chat.css's: the text 10px under the edge, the buttons right under it", () => {
  assert.equal(of('#input', CHAT_RULES).padding, '10px 14px');
  assert.equal(of('.input-marks', CHAT_RULES).padding, '10px calc(14px + var(--bar, 0px)) 10px 14px');
});
