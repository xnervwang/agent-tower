// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The command menu of a Claude Code or OpenCode page with its last row lit, as the Claude Code panel's new look scrolls
 * it (media/claude-version-row.js toEnd, media/chat.js): the panel keeps 6em under the last row of its last section, so
 * that lit by the keys (Up with no row lit, or Down to it), the list goes to its end and the row with the program's version
 * under it shows too. Any other row comes into view the least way, as before; a Codex page has no such module.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const VR = require('../../media/claude-version-row.js');

const CHAT = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* A list of `n` rows of the menu, each { cls }, and its querySelectorAll of '.menu-item'. */
function listOf(classes) {
  const rows = classes.map((cls) => ({ cls }));
  return { rows, querySelectorAll: (sel) => (sel === '.menu-item' ? rows.filter((r) => r.cls === 'menu-item') : []) };
}

test('the list goes to its end when its last row is lit, and not for another row', () => {
  const list = listOf(['model-group-label', 'menu-item', 'menu-item', 'model-group-label', 'menu-item', 'menu-version']);
  const items = list.rows.filter((r) => r.cls === 'menu-item');
  assert.equal(VR.toEnd(list, items[2]), true, 'the last row, the version row under it');
  assert.equal(VR.toEnd(list, items[1]), false, 'the last row of a section that is not the last');
  assert.equal(VR.toEnd(list, items[0]), false);
  const words = listOf(['model-group-label', 'menu-item', 'menu-item']);
  assert.equal(VR.toEnd(words, words.rows[2]), true, 'with words typed and no version row, the last row too');
  assert.equal(VR.toEnd(list, null), false, 'no row lit');
  assert.equal(VR.toEnd(null, items[2]), false);
  assert.equal(VR.toEnd(listOf([]), items[2]), false, 'a row of another list');
});

test('the page scrolls its command menu to its end once the lit row is placed, where the module says so', () => {
  const at = CHAT.indexOf("if (menu.kind === 'slash' && VR && VR.toEnd(menuEl, active)) menuEl.scrollTop = menuEl.scrollHeight - menuEl.clientHeight;");
  assert.ok(at > 0, 'the line is in chat.js');
  const least = CHAT.lastIndexOf('else if (bottom > menuEl.scrollTop + menuEl.clientHeight) menuEl.scrollTop = bottom - menuEl.clientHeight;', at);
  assert.ok(least > 0 && at - least < 200, 'right after the lit row is brought into view the least way');
  assert.match(CHAT, /const VR = AGENT !== 'Codex' && window\.ClaudeVersionRow \? window\.ClaudeVersionRow : null;/, 'a Codex page has no VR, its menu as before');
});
