// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The placeholder a Claude Code or OpenCode page draws over its empty message box (chat.js input-hint), which also
 * shows a prompt suggestion and the keys that bring the editor's selection in: in the panel's quiet ink, as the Claude
 * Code panel's new look draws its own (its message box takes --app-quiet-foreground for the placeholder colour), not in
 * the theme's placeholder colour. The quiet ink is the one claude-look.css works out for these pages, the theme's
 * description colour in a high contrast theme. A Codex page keeps the theme's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const ROWS = css.rulesOf(read('claude-composer-rows.css'));
const CHAT = css.rulesOf(chatText.style());
const LOOK = css.rulesOf(read('claude-look.css'));

const P = 'body[data-look="panel"]';
const HINT = `${P} #input:placeholder-shown + .input-hint`;

test('the placeholder, the suggestion and the selection keys are in the quiet ink', () => {
  assert.equal(css.of(ROWS, HINT).color, 'var(--cc-quiet)');
  assert.ok(at('claude-composer-rows.css') > at('chat.css'), "after chat.css's rule for the same selector");
  assert.equal(css.of(CHAT, HINT).color, 'var(--vscode-input-placeholderForeground)', "chat.css's, which this one replaces");
  /* The keys and the words inside the hint take its colour. */
  assert.ok(!css.of(CHAT, '.input-hint.has-keys > .input-hint-keys').color, 'the keys set no colour of their own');
});

test('the quiet ink is set on every page that is not Codex\'s, the description colour in high contrast', () => {
  assert.match(css.of(LOOK, P)['--cc-quiet'], /^rgb\(from color-mix\(in srgb, oklab\(from var\(--cc-faded\) min\(l, \.72\)/);
  assert.match(css.of(LOOK, `body.vscode-light${P.slice(4)}`)['--cc-quiet'], /clamp\(\.49, l, \.51\)/);
  assert.equal(css.of(LOOK, `body.vscode-high-contrast${P.slice(4)}`)['--cc-quiet'], 'var(--vscode-descriptionForeground)');
  assert.ok(at('claude-look.css') >= 0, 'the page loads the sheet that sets it');
});

test("a Codex page's message box keeps the theme's placeholder colour", () => {
  assert.equal(css.of(CHAT, '#input::placeholder').color, 'var(--vscode-input-placeholderForeground)');
  assert.ok(ROWS.every((r) => r.selector.startsWith(P)), 'no rule of the sheet reaches a Codex page');
});
