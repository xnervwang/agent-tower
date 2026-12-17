// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Focus view button under the message box of a Claude Code or OpenCode page (media/claude-composer-footer.css), at
 * 0.6 of its opacity while Focus view is off and whole while it is on, as Claude Code Plus draws its own beside the
 * Claude Code panel's buttons. A Codex page keeps its own row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-composer-footer.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const RULES = css.rulesOf(SHEET);
const P = 'body:not([data-agent="Codex"])';

test('the Focus view button is at 0.6 of its opacity while Focus view is off and whole while it is on, as Claude Code Plus draws its own', () => {
  assert.deepEqual(css.of(RULES, `${P} #focusBtn:not([aria-pressed="true"])`), { opacity: '0.6' });
  /* Nothing else sets the button's opacity. */
  for (const r of [...RULES, ...css.rulesOf(CHAT_CSS)]) if (/#focusBtn/.test(r.selector) && 'opacity' in r.decl) {
    assert.equal(r.selector, `${P} #focusBtn:not([aria-pressed="true"])`);
  }
  /* Its 191 bright glyph on the footer's 29 at 0.6 of its opacity: 126, the panel's measured 127 at most. */
  assert.ok(Math.abs(Math.round(0.6 * 191 + 0.4 * 29) - 127) <= 1);
});
