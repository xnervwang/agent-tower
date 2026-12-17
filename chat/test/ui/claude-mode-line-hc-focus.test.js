// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the focus ring of a high contrast theme on a Claude Code page whose message box shows the auto mode line:
 * the line is docked over the box, outside it (claude-mode-line-dock.css), so the box keeps the ring chat.css draws
 * round the whole box, and the line keeps its own edge (media/claude-permission-mode.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const LINE_CSS = fs.readFileSync(path.join(MEDIA, 'claude-permission-mode.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');

/* Each rule of `css` (no nested rules): selector text -> { property: value }, rules for the same selector merged. */
function rulesOf(css) {
  const out = new Map();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, ' ');
    const decl = out.get(sel) || {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim().replace(/\s+/g, ' ');
    }
    out.set(sel, decl);
  }
  return out;
}
const LINE = rulesOf(LINE_CSS);
const CHAT = rulesOf(CHAT_CSS);
const rule = (rules, sel) => rules.get(sel) || {};

const WHOLE = 'body.vscode-high-contrast #composer:focus-within';

test('chat.css rings the whole message box 2px in the mode\'s colour in a high contrast theme, its edge 1px with corners of 12px', () => {
  const whole = rule(CHAT, WHOLE);
  assert.deepEqual([whole.outline, whole['outline-offset']], ['2px solid var(--box-mode)', '-1px']);
  const box = rule(CHAT, '#composer');
  assert.match(box.border, /^1px solid /, 'the box\'s edge is 1px');
  assert.equal(box['border-radius'], '12px');
});

test('the line\'s own box over the message box\'s edge is unchanged: its top and sides the contrast border', () => {
  const r = rule(LINE, 'body.vscode-high-contrast .cl-mode-line');
  assert.equal(r.margin, '-1px -1px 1px');
  assert.match(r.border, /^1px solid var\(--at-hairline-strong\b/);
  assert.equal(r['border-bottom'], 'none');
});

test('the line\'s style sheet comes after chat.css in the page', () => {
  const { STYLES } = require('../../src/ui/page-files.js');
  const at = (name) => STYLES.findIndex(([folder, file]) => folder === 'media' && file === name);
  const a = at('chat.css'), b = at('claude-permission-mode.css');
  assert.ok(a >= 0 && b > a, `claude-permission-mode.css (${b}) is loaded after chat.css (${a})`);
});
