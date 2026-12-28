// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The text boxes of a card whose placeholder can be wider than the box, on every agent's page: the box for other words
 * on a request card ("Tell Codex what to do instead", media/chat-look.css) and the box for an answer of one's own on a
 * Codex question card ("Or write your own response", media/codex-ask.css). A placeholder wider than the box ends in an
 * ellipsis, and no sheet the page loads sets another text-overflow on these boxes, so that a Codex card, which has no
 * other rules for them, cuts the placeholder as the Claude Code and OpenCode cards do rather than in the middle of a word.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');
const { STYLES, FOLDERS } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const read = (folder, file) => fs.readFileSync(path.join(ROOT, ...FOLDERS[folder], file), 'utf8');

test('a card\'s text box ends a placeholder too wide for it in an ellipsis, on any page', () => {
  assert.deepEqual([of(rulesOf(read('media', 'chat-look.css')), '.perm-deny-row .perm-deny:placeholder-shown')['text-overflow'],
    of(rulesOf(read('media', 'codex-ask.css')), '.cx-ask-own:placeholder-shown')['text-overflow']], ['ellipsis', 'ellipsis']);
  const other = [];
  for (const [folder, file] of STYLES.filter((e) => e[0] === 'media' && e[1].endsWith('.css'))) {
    for (const r of rulesOf(read(folder, file))) {
      const v = r.decl['text-overflow'];
      if (v && v !== 'ellipsis' && /\.(?:perm-deny|cx-ask-own)(?![\w-])/.test(r.selector)) other.push(`${file}: ${r.selector} { text-overflow: ${v} }`);
    }
  }
  assert.deepEqual(other, []);
});
