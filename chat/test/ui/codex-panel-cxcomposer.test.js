// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of a Codex page's message box it shares with the Claude Code panel (media/codex-composer.css over
 * media/chat.css, media/codex-chrome.js): the text's room in the box, the placeholder's ink, the Focus view button's
 * dimming while Focus view is off, and the model button's box and its name for a screen reader, as the Claude Code
 * panel's new look has them and a Claude Code page draws them (claude-composer-rows.css, claude-composer-footer.css,
 * claude-model-pill.css), whose own rules stay off a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const COMPOSER = read('media', 'codex-composer.css');
const CHROME_JS = read('media', 'codex-chrome.js');
const FILES = read('src', 'ui', 'page-files.js');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of the top-level rules whose selector is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...css.matchAll(new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among `body`, the last one where it is declared again, or null. */
function value(body, prop) {
  const all = [...String(body || '').matchAll(new RegExp(`(?:^|\\n)\\s*${quoted(prop)}:\\s*([^;]+);`, 'g'))];
  return all.length ? all[all.length - 1][1].trim() : null;
}
const P = 'body[data-agent="Codex"]';

test('the text 12px under the box\'s edge and 10px over the buttons, 11px in at the left and 3px at the right', () => {
  const input = rule(COMPOSER, `${P} #input`);
  assert.equal(value(input, 'padding'), '12px 3px 10px 11px');
  assert.equal(value(input, 'scrollbar-gutter'), 'stable');
  assert.equal(value(input, 'max-height'), 'calc(min(25vh, max(1lh, round(down, 25vh, 1lh))) + 22px)', 'whole lines past the 22px of padding');
  assert.equal(value(rule(COMPOSER, `${P} #input::-webkit-scrollbar`), 'width'), '8px');
  assert.equal(value(rule(COMPOSER, `${P} .input-marks`), 'padding'), '12px calc(3px + var(--bar, 0px)) 10px 11px', 'the marks keep the text\'s room');
});

test('the placeholder in the quiet ink, as the Claude Code panel draws its own', () => {
  assert.equal(value(rule(COMPOSER, `${P} #input::placeholder`), 'color'), 'var(--at-ink-quiet)');
});

test('the Focus view button at 0.6 of its opacity while Focus view is off', () => {
  assert.equal(value(rule(COMPOSER, `${P} #focusBtn:not([aria-pressed="true"])`), 'opacity'), '0.6');
});

test('the model button a box 26px high with 6px at its sides, filling its pill', () => {
  const pill = rule(COMPOSER, `${P} #tools .model-pill`);
  assert.equal(value(pill, 'height'), '26px');
  assert.equal(value(pill, 'padding'), '0');
  const model = rule(COMPOSER, `${P} #tools .model-pill #model`);
  assert.equal(value(model, 'height'), '26px');
  assert.equal(value(model, 'padding'), '0 6px');
  assert.equal(value(model, 'line-height'), '26px');
});

test('the model button is read out as "Switch model or effort" once the models are listed', () => {
  assert.match(CHROME_JS, /const MODEL_BUTTON_NAME = 'Switch model or effort';/);
  assert.match(CHROME_JS, /if \(modelPillState\(btn, modelsState\)\) return;\n(?:\s*\/\*[^\n]*\*\/\n)?\s*btn\.setAttribute\('aria-label', MODEL_BUTTON_NAME\);/,
    'set by paintModel after the loading and failed states have had their say');
});

test('the sheet comes after chat.css, so that its rules win where they are as specific', () => {
  assert.ok(FILES.indexOf("'codex-composer.css'") > FILES.indexOf("'chat.css'"), 'codex-composer.css after chat.css');
});
