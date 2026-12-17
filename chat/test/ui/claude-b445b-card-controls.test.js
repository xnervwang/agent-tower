// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The states of a Claude Code or OpenCode request card's controls, as the Claude Code panel's new look draws them
 * (media/claude-card-states.css): the fold button with the keys' focus on the faint fill and ringed 2px inside its
 * edge; the fold buttons and a question card's close button under the pointer in a high contrast theme framed by a
 * dashed line of the focus colour 1px inside their edge, on no fill; the answer with the keys' focus in a high
 * contrast theme filled as the main button is there; the pointer over where an answer is kept or over its arrow
 * lighting the arrow's strip and not the answer. Each rule outweighs the one it replaces and comes after it, and a
 * Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const STATES = rulesOf(read('claude-card-states.css'));
const LOOK = rulesOf(read('claude-look.css'));
const CHAT = rulesOf(read('chat.css'));
const files = STYLES.map((s) => s[s.length - 1]);

const CARD = 'body:not([data-agent="Codex"]) .permission:not(.settled)';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"]) .permission:not(.settled)';
const HC_DARK = 'body.vscode-high-contrast:not(.vscode-high-contrast-light):not([data-agent="Codex"]) .permission:not(.settled)';
const ANSWER = '.perm-actions > button[data-decision]';
const heavier = (a, b) => compare(specificity(a), specificity(b)) > 0;

test('the sheet comes after the sheets whose rules it replaces', () => {
  const at = (f) => files.indexOf(f);
  assert.ok(at('claude-card-states.css') > at('claude-look.css'));
  assert.ok(at('claude-card-states.css') > at('chat.css'));
});

test('the fold button with the keys focus is on the faint fill, ringed 2px inside its edge', () => {
  const d = of(STATES, `${CARD} .perm-fold:focus-visible`);
  assert.equal(d.outline, 'var(--at-focus-outline)');
  assert.equal(d['outline-offset'], '-2px');
  assert.equal(d.color, 'var(--cc-primary)');
  assert.equal(d.background, 'linear-gradient(var(--at-fill-hover), var(--at-fill-hover)), var(--at-raised)');
  assert.equal(of(STATES, `${HC} .perm-fold:focus-visible`).background, 'var(--at-raised)');
  /* As heavy as the rule under the pointer and later, which draws it on the same fill in the same ink. */
  assert.ok(compare(specificity(`${CARD} .perm-fold:focus-visible`), specificity(`${CARD} .perm-fold:hover`)) >= 0);
});

test('in a high contrast theme the fold and close buttons under the pointer are framed by a dashed line, on no fill', () => {
  const fold = of(STATES, `${HC} .perm-fold:hover:not(:focus-visible)`);
  assert.equal(fold.outline, '1px dashed var(--at-accent)');
  assert.equal(fold['outline-offset'], '-1px');
  assert.equal(fold.background, 'var(--at-raised)');
  assert.ok(heavier(`${HC} .perm-fold:hover:not(:focus-visible)`, `${CARD} .perm-fold:hover`));
  const askSel = 'body.vscode-high-contrast:not([data-agent="Codex"]) .question.cc-ask.cc-tabs :is(.q-card-fold, .q-card-close):hover:not(:focus-visible)';
  const ask = of(STATES, askSel);
  assert.equal(ask.outline, '1px dashed var(--at-accent)');
  assert.equal(ask['outline-offset'], '-1px');
  assert.equal(ask.background, 'none');
  assert.ok(heavier(askSel, '.q-card-fold:hover'), 'over chat.css\'s fill under the pointer');
  assert.ok(of(CHAT, '.q-card-fold:hover').background, 'chat.css fills it under the pointer');
  /* The focus colour the line is drawn in is the theme's focus border in a high contrast theme. */
  const hcRoot = CHAT.filter((r) => r.selector === 'body.vscode-high-contrast' && r.decl['--at-accent']);
  assert.ok(hcRoot.some((r) => r.decl['--at-accent'] === 'var(--vscode-focusBorder)'));
});

test('in a high contrast theme the answer with the keys focus is filled as the main button is there', () => {
  const sel = `${HC} ${ANSWER}:focus:enabled`;
  const d = of(STATES, sel);
  assert.equal(d.background, 'var(--at-main-button-fill)');
  assert.equal(d.color, 'var(--at-main-button-text)');
  assert.equal(d['box-shadow'], 'inset 0 0 0 1px var(--vscode-contrastBorder)');
  const dark = of(STATES, `${HC_DARK} ${ANSWER}:focus:enabled`);
  assert.equal(dark.background, 'var(--cc-main-fill)');
  assert.equal(dark.color, 'var(--cc-main-text)');
  /* It outweighs the high contrast rules for every answer, the lit one and the one under the pointer. */
  /* claude-look.css gives those rules to every page but a Codex page's link card (codex-101-all). */
  const LOOK_HC = 'body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link)';
  for (const over of [`${LOOK_HC} ${ANSWER}`, `${LOOK_HC} .perm-actions > button.primary[data-decision]`, `${LOOK_HC} ${ANSWER}:hover:enabled`]) {
    assert.ok(LOOK.some((r) => r.selector === over), over);
    assert.ok(compare(specificity(sel), specificity(over)) >= 0, over);
  }
  assert.equal(of(STATES, `${HC} ${ANSWER}:focus:enabled .perm-words b`).color, 'inherit');
  assert.equal(of(STATES, `${HC} .perm-actions > button[data-esc="Esc"]:focus:enabled::after`).color, 'inherit');
});

test('the pointer over where an answer is kept or over its arrow lights the arrow and not the answer', () => {
  const sel = `${CARD} ${ANSWER}:not(.primary):not(:focus):has(.perm-place:hover, > .perm-more:hover)`;
  assert.equal(of(STATES, sel).background, 'transparent');
  assert.ok(heavier(sel, `${CARD} ${ANSWER}:hover`));
  assert.ok(heavier(sel, `${HC} ${ANSWER}:hover:enabled`), 'over the high contrast fill under the pointer');
  const arrow = `${CARD} ${ANSWER}:has(.perm-place:hover) > .perm-more`;
  assert.equal(of(STATES, arrow).background, 'color-mix(in srgb, currentColor 12%, transparent)');
  assert.equal(of(LOOK, `${CARD} ${ANSWER} > .perm-more:hover`).background, 'color-mix(in srgb, currentColor 12%, transparent)');
});

test('a Codex page keeps its own', () => {
  for (const r of STATES) assert.ok(/\[data-agent="Codex"\]|data-agent="Claude Code"/.test(r.selector), r.selector);
});
