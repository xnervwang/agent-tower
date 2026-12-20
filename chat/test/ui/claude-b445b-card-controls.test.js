// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code and OpenCode pages use media/claude-card-states.css to match the Claude Code panel's current design
 * for request cards: keyboard focus gives a fold button a faint fill and a ring 2px inside its edge; in high contrast,
 * hovered fold buttons and a hovered question card close button have no fill and a dashed outline in the focus colour
 * 1px inside the edge; in high contrast, an answer button with keyboard focus uses the main button's colours; hovering
 * the grant location (.perm-place) or the arrow highlights only the arrow strip. Each rule outweighs the one it
 * replaces and comes after it, and a Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { STYLES } = require('../../src/ui/page-files');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const STATES = rulesOf(read('claude-card-states.css'));
const LOOK = rulesOf(read('claude-look.css'));
const CHAT = rulesOf(chatText.style());
const files = STYLES.map((s) => s[s.length - 1]);

const CARD = 'body[data-look="panel"] .permission:not(.settled)';
const HC = 'body.vscode-high-contrast[data-look="panel"] .permission:not(.settled)';
const HC_DARK = 'body.vscode-high-contrast:not(.vscode-high-contrast-light)[data-look="panel"] .permission:not(.settled)';
const ANSWER = '.perm-actions > button[data-decision]';
const heavier = (a, b) => compare(specificity(a), specificity(b)) > 0;

test('the sheet comes after the sheets whose rules it replaces', () => {
  const at = (f) => files.indexOf(f);
  assert.ok(at('claude-card-states.css') > at('claude-look.css'));
  assert.ok(at('claude-card-states.css') > at('chat.css'));
});

test('the fold button with keyboard focus is on the faint fill, with an outline 2px inside its edge', () => {
  const d = of(STATES, `${CARD} .perm-fold:focus-visible`);
  assert.equal(d.outline, 'var(--at-focus-outline)');
  assert.equal(d['outline-offset'], '-2px');
  assert.equal(d.color, 'var(--cc-primary)');
  assert.equal(d.background, 'linear-gradient(var(--at-fill-hover), var(--at-fill-hover)), var(--at-raised)');
  assert.equal(of(STATES, `${HC} .perm-fold:focus-visible`).background, 'var(--at-raised)');
  /* At least as specific as the :hover rule, which comes later and sets the same background and colour. */
  assert.ok(compare(specificity(`${CARD} .perm-fold:focus-visible`), specificity(`${CARD} .perm-fold:hover`)) >= 0);
});

test('in a high contrast theme the fold and close buttons under the pointer are framed by a dashed line, on no fill', () => {
  const fold = of(STATES, `${HC} .perm-fold:hover:not(:focus-visible)`);
  assert.equal(fold.outline, '1px dashed var(--at-accent)');
  assert.equal(fold['outline-offset'], '-1px');
  assert.equal(fold.background, 'var(--at-raised)');
  assert.ok(heavier(`${HC} .perm-fold:hover:not(:focus-visible)`, `${CARD} .perm-fold:hover`));
  const askSel = 'body.vscode-high-contrast[data-look="panel"] .question.cc-ask.cc-tabs :is(.q-card-fold, .q-card-close):hover:not(:focus-visible)';
  const ask = of(STATES, askSel);
  assert.equal(ask.outline, '1px dashed var(--at-accent)');
  assert.equal(ask['outline-offset'], '-1px');
  assert.equal(ask.background, 'none');
  assert.ok(heavier(askSel, '.q-card-fold:hover'), 'more specific than chat.css\'s hover fill');
  assert.ok(of(CHAT, '.q-card-fold:hover').background, 'chat.css fills it under the pointer');
  /* In a high contrast theme --at-accent, the colour of the focus line, is the theme's focus border. */
  const hcRoot = CHAT.filter((r) => r.selector === 'body.vscode-high-contrast' && r.decl['--at-accent']);
  assert.ok(hcRoot.some((r) => r.decl['--at-accent'] === 'var(--vscode-focusBorder)'));
});

test('in a high contrast theme an answer with keyboard focus is in the main button\'s colours', () => {
  const sel = `${HC} ${ANSWER}:focus:enabled`;
  const d = of(STATES, sel);
  assert.equal(d.background, 'var(--at-main-button-fill)');
  assert.equal(d.color, 'var(--at-main-button-text)');
  assert.equal(d['box-shadow'], 'inset 0 0 0 1px var(--vscode-contrastBorder)');
  const dark = of(STATES, `${HC_DARK} ${ANSWER}:focus:enabled`);
  assert.equal(dark.background, 'var(--cc-main-fill)');
  assert.equal(dark.color, 'var(--cc-main-text)');
  /* At least as specific as claude-look.css's high contrast rules for an answer, the primary answer and a hovered
     answer. claude-look.css sets those rules on request cards of every page except a Codex link card (.cx-link). */
  const LOOK_HC = 'body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link)';
  for (const over of [`${LOOK_HC} ${ANSWER}`, `${LOOK_HC} .perm-actions > button.primary[data-decision]`, `${LOOK_HC} ${ANSWER}:hover:enabled`]) {
    assert.ok(LOOK.some((r) => r.selector === over), over);
    assert.ok(compare(specificity(sel), specificity(over)) >= 0, over);
  }
  assert.equal(of(STATES, `${HC} ${ANSWER}:focus:enabled .perm-words b`).color, 'inherit');
  assert.equal(of(STATES, `${HC} .perm-actions > button[data-esc="Esc"]:focus:enabled::after`).color, 'inherit');
});

test('with the pointer on an answer\'s place or its arrow, the arrow is highlighted and the answer is not', () => {
  const sel = `${CARD} ${ANSWER}:not(.primary):not(:focus):has(.perm-place:hover, > .perm-more:hover)`;
  assert.equal(of(STATES, sel).background, 'transparent');
  assert.ok(heavier(sel, `${CARD} ${ANSWER}:hover`));
  assert.ok(heavier(sel, `${HC} ${ANSWER}:hover:enabled`), 'more specific than the high contrast hover fill');
  const arrow = `${CARD} ${ANSWER}:has(.perm-place:hover) > .perm-more`;
  assert.equal(of(STATES, arrow).background, 'color-mix(in srgb, currentColor 12%, transparent)');
  assert.equal(of(LOOK, `${CARD} ${ANSWER} > .perm-more:hover`).background, 'color-mix(in srgb, currentColor 12%, transparent)');
});

test('a Codex page keeps its own', () => {
  for (const r of STATES) assert.ok(/\[data-look="(?:codex|panel)"\]|data-agent="Claude Code"/.test(r.selector), r.selector);
});
