// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The marks of the row under the message box of a Claude Code or OpenCode page and of the auto mode notice over it
 * (media/claude-footer-marks.css), drawn in lines as the Claude Code panel's new look draws them; the box's raised ground
 * in a light theme; and the focus ring of the row's buttons, drawn inside them, with the box's edge at rest while one has
 * the focus. A Codex page keeps chat.css's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, rgb } = require('./palette');
const css = require('./css-rules');
const { STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-footer-marks.css'), 'utf8');
const RULES = css.rulesOf(SHEET);
/* The page's own colours, which the marks are drawn in. */
const PAGE_RULES = css.rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8'));
const P = 'body[data-look="panel"]';
const decoded = (v) => decodeURIComponent(String(v || '').replace(/^url\("data:image\/svg\+xml,/, '').replace(/"\)$/, ''));

test('the sheet loads after the sheets whose rules it replaces', () => {
  const order = STYLES.map((e) => e[1]);
  const at = order.indexOf('claude-footer-marks.css');
  assert.ok(at > 0);
  for (const before of ['chat.css', 'claude-permission-mode.css', 'claude-composer-footer.css']) assert.ok(order.indexOf(before) < at, before);
});

test('no rule of the sheet reaches a Codex page', () => {
  for (const r of RULES) for (const one of css.topLevel(r.selector)) assert.match(one, /\[data-look="panel"\]|\[data-agent="Claude Code"\]/, one);
});

test('the plus, the slash in its box, the arrow, the info sign and the x are drawn in lines with round ends', () => {
  const marks = css.of(RULES, P);
  const plus = decoded(marks['--mark-plus']);
  assert.match(plus, /stroke-width='1.25'/);
  assert.match(plus, /stroke-linecap='round'/);
  assert.match(plus, /M8 2.6v10.8M2.6 8h10.8/);
  /* The slash and the arrow are the panel's own SlashShortcutCommand and ArrowUp icons;
     chat/test/ui/claude-official-glyphs.test.js checks the drawings. */
  const slash = decoded(marks['--mark-slash']);
  assert.match(slash, /<path d='M10\.675 2\.125L5\.325 2\.125C4\.205 2\.125/);
  assert.match(slash, /<line x1='9\.875' y1='5\.375' x2='6\.125' y2='10\.625'\/>/);
  const arrow = decoded(marks['--mark-arrow']);
  assert.match(arrow, /stroke-width='1.56'/);
  assert.match(arrow, /<path d='M8 13\.375L8 3M4 7L8 3L12 7'\/>/);
  assert.match(decoded(marks['--mark-info']), /<circle cx='8' cy='8' r='6.4'\/>/);
  assert.match(decoded(marks['--mark-cross']), /M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8/);
  assert.equal(css.of(RULES, `${P} #attach > .codicon`)['--mark'], 'var(--mark-plus)');
  assert.equal(css.of(RULES, `${P} #slashBtn > span`)['--mark'], 'var(--mark-slash)');
  assert.equal(css.of(RULES, `${P} #send > .codicon`)['--mark'], 'var(--mark-arrow)');
  assert.equal(css.of(RULES, `${P} .cl-mode-line > .codicon-info`)['--mark'], 'var(--mark-info)');
  assert.equal(css.of(RULES, `${P} .cl-mode-line-close > .codicon`)['--mark'], 'var(--mark-cross)');
  /* The marks are a mark's size, the glyphs they replace gone. */
  const box = RULES.find((r) => r.selector.includes(`${P} #slashBtn > span`) && r.decl.mask);
  assert.ok(box);
  assert.equal(box.decl.width, 'var(--cc-icon, 16px)');
  assert.equal(box.decl.height, 'var(--cc-icon, 16px)');
  assert.equal(box.decl['font-size'], '0');
  assert.equal(box.decl.border, 'none');
  assert.ok(RULES.some((r) => /> \.codicon::before$/.test(r.selector) && r.decl.content === 'none'));
});

test('the empty send arrow is the mode colour 70% over the raised ground: (213,135,100) in Light 2026', () => {
  assert.equal(css.of(RULES, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast) #send.empty')['--send-mark'], 'color-mix(in srgb, var(--cc-edge) 70%, var(--box-raised))');
  /* In a light theme the mode colour is the page's clay, which is Claude's deep orange in palette.css, 70% over the
     white box. */
  assert.equal(css.of(PAGE_RULES, 'body.vscode-light[data-agent="Claude Code"]')['--cc-edge'], 'var(--cc-clay)');
  assert.equal(css.of(PAGE_RULES, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast)')['--cc-clay'], 'var(--palette-claude-code-deep)');
  assert.deepEqual(rgb(colour('claude-code', 'deep')).map((c) => Math.round(0.7 * c + 0.3 * 255)), [213, 135, 100]);
});

test('in a light theme the message box is white 40% into the editor background, or the side bar on a side bar ground', () => {
  assert.equal(css.of(RULES, `body.vscode-light[data-look="panel"] #composer`)['--box-raised'], 'color-mix(in srgb, white 40%, var(--vscode-editor-background, var(--page-bg)))');
  assert.equal(css.of(RULES, `body.vscode-light[data-ground="side-bar"][data-look="panel"] #composer`)['--box-raised'], 'color-mix(in srgb, white 40%, var(--vscode-sideBar-background, var(--page-bg)))');
});

test('a row button rings 2px inside, the send button keeps its ring outside, and the box edge rests while one has the focus', () => {
  const ring = RULES.find((r) => r.selector.includes('#tools :is(button, summary):not(.send-btn):not(.ctx-drop):focus-visible'));
  assert.ok(ring);
  assert.equal(ring.decl['outline-offset'], '-2px');
  assert.equal(css.of(RULES, `${P} #dock:not(:has(> :is(#menu, #modelMenu):not([hidden]))) > #composer:focus-within:has(#tools :focus-visible)`)['border-color'], 'var(--box-at-rest, var(--at-hairline-strong))');
  assert.equal(css.of(RULES, `body.vscode-high-contrast[data-look="panel"] #dock:not(:has(> :is(#menu, #modelMenu):not([hidden]))) > #composer:focus-within:has(#tools :focus-visible)`)['outline-color'], 'var(--box-at-rest, var(--at-hairline-strong))');
});
