// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keyboard focus ring of the model button under a Codex page's message box (media/codex-composer.css): 2px, as
 * Codex's own model button has it, and drawn inside the button, since the pill around it (media/chat.css #tools
 * .model-pill) hides what is drawn outside it and every button's own ring is 1px outside it. The window step
 * cx-composer-menu gives the button the focus and reads its ring.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of the rule whose selector list is `sel`, or null. */
function rule(css, sel) {
  const m = new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}
const value = (body, prop) => { const m = body ? new RegExp(`(?:^|\\s)${quoted(prop)}:\\s*([^;\\n]+);`).exec(body) : null; return m ? m[1].trim() : null; };

test('the model button\'s focus ring on a Codex page is 2px and inside the button, where the pill does not hide it', () => {
  const ring = rule(read('codex-composer.css'), 'body[data-agent="Codex"] #tools .model-pill #model:focus-visible');
  assert.ok(ring, 'a ring of its own on a Codex page');
  assert.equal(value(ring, 'outline'), '2px solid var(--at-theme-accent, var(--vscode-focusBorder))', 'in the theme\'s accent, as the page\'s other rings');
  assert.equal(value(ring, 'outline-offset'), '-2px', 'as far inside as it is wide');
  /* Why: the pill hides its overflow, and the ring every button has is drawn outside it. */
  const chat = read('chat.css');
  assert.equal(value(rule(chat, 'body[data-agent] #tools .model-pill'), 'overflow'), 'hidden');
  assert.equal(value(rule(chat, 'button:focus-visible, select:focus-visible, summary:focus-visible, input:focus-visible'), 'outline-offset'), '1px');
});
