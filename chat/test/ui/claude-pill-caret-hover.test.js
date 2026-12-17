// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The caret after a pill that folds a change (Declined, Stopped, Interrupted) pointed at, on a Claude Code or OpenCode
 * page, as the Claude Code panel's new look draws its button for it (media/claude-ended-fold.css): the caret in the
 * text's colour, the pill in its own ink and with no underline, the box that takes the pointer the focus ring's, as a
 * count's is. A count's button keeps its underline and its words' colour pointed at.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const SHEET = rulesOf(read('claude-ended-fold.css'));
const LOOK = rulesOf(read('claude-row-look.css'));

const PG = 'body:not([data-agent="Codex"])';
const BUTTON = `${PG} .tool-head > .tool-state.ended-fold`;
const COUNT = `${PG} .tool-head > .tool-state.count-fold`;
const PRIMARY = 'var(--cc-primary, var(--vscode-foreground))';

test("pointed at, the caret of any such button, a pill's too, is in the text's colour", () => {
  const over = of(SHEET, `${BUTTON}:hover > .ended-caret`);
  assert.deepEqual(over, { stroke: PRIMARY });
  const rest = `${BUTTON} > .ended-caret`;
  assert.equal(of(SHEET, rest).stroke, 'var(--cc-quiet, var(--at-ink-quiet))', 'at rest the quiet ink');
  assert.ok(compare(specificity(`${BUTTON}:hover > .ended-caret`), specificity(rest)) > 0, 'over the quiet ink');
  /* The text's colour by name, not the pill's own ink, which currentColor would be on a pill. */
  assert.notEqual(over.stroke, 'currentColor');
  assert.equal(of(SHEET, `${COUNT}:hover`).color, PRIMARY, "a count's words are that colour then too");
});

test("pointed at, a pill keeps its own ink and gets no underline: those rules are a count's only", () => {
  for (const r of SHEET) {
    const sets = Object.keys(r.decl);
    if (/:hover/.test(r.selector) && !/> \.ended-caret$/.test(r.selector)) {
      assert.match(r.selector, /\.count-fold/, `${r.selector} sets ${sets.join(', ')} on a pill`);
    }
    if (sets.some((k) => k.startsWith('text-decoration') || k === 'text-underline-offset')) {
      assert.match(r.selector, /\.count-fold/, `${r.selector} underlines a pill`);
    }
  }
  /* The pill's ink, from claude-row-look.css, is no rule of this sheet's to change. */
  const pill = `${PG} .tool:not(.state-done) > .tool-head > .tool-state.declined:not(:empty)`;
  assert.equal(of(LOOK, pill).color, 'var(--cc-outcome-ink)');
  assert.ok(!SHEET.some((r) => /\.ended-fold:hover$/.test(r.selector)), 'no rule colours the pill pointed at');
});

test("the box that takes the pointer is every such button's, 4px past the pill and the caret, the focus ring's", () => {
  const box = of(SHEET, `${BUTTON}::after`);
  const ring = of(SHEET, `${BUTTON}:focus-visible::before`);
  assert.equal(box.content, "''");
  assert.equal(box.position, 'absolute');
  for (const k of ['top', 'right', 'left', 'height', 'translate']) assert.equal(box[k], ring[k], k);
  assert.deepEqual(SHEET.filter((r) => /::after$/.test(r.selector)).map((r) => r.selector), [`${BUTTON}::after`], 'one such box');
});
