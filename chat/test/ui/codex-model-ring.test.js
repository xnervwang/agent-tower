// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keyboard focus ring of the model button under a Codex page's message box (media/codex-composer.css): 2px, as
 * Codex's own model button has it, and drawn inside the button, since the pill around it (media/chat.css #tools
 * .model-pill) clips anything beyond its edge, and the page's usual ring sits 1px outside a button. The window step
 * cx-composer-menu focuses the button and reads its ring.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function rule(css, sel) {
  const m = new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}
const value = (body, prop) => { const m = body ? new RegExp(`(?:^|\\s)${quoted(prop)}:\\s*([^;\\n]+);`).exec(body) : null; return m ? m[1].trim() : null; };

test('the model button\'s focus ring on a Codex page: 2px', () => {
  const ring = rule(read('codex-composer.css'), 'body[data-look="codex"] #tools .model-pill #model:focus-visible');
  assert.ok(ring, 'a rule of its own for this button');
  assert.equal(value(ring, 'outline'), '2px solid var(--at-theme-accent, var(--vscode-focusBorder))', 'in the theme\'s accent, like the page\'s other rings');
  assert.equal(value(ring, 'outline-offset'), '-2px');
  const chat = chatText.style();
  assert.equal(value(rule(chat, 'body[data-agent] #tools .model-pill'), 'overflow'), 'hidden');
  assert.equal(value(rule(chat, 'button:focus-visible, select:focus-visible, summary:focus-visible, input:focus-visible'), 'outline-offset'), '1px');
});
