// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that the handbook's paragraphs on a few of the Claude Code page's cards and lines name the words the page
 * shows, each taken from the code that writes it: a question card closed with its x (Cancel) leaves its row saying
 * Declined with a line Interrupted under it, not Dismissed; a file request outside the conversation's folder has
 * "Outside the <folder> folder."; an answered "Switch to bypass permissions?" leaves a line Switched to or Stayed in;
 * in an untrusted folder the model and mode buttons read Model and Mode, with the mode's tooltip; and the Open diff
 * sentence names the pages whose edit and write rows have that button. It pins these words and facts, not how the
 * paragraphs word the rest.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CLAUDE = read('docs/claude.md').split('\n');
const CHAT = read('docs/chat.md').split('\n');
/* The page's script, read as chat/test/ui/page-text.js gives it. */
const PAGE = require('./page-text').script();
/* The one line of `lines` that starts with `head`. */
const line = (lines, head) => {
  const hits = lines.filter((l) => l.startsWith(head));
  assert.equal(hits.length, 1, `one paragraph starts with ${head}`);
  return hits[0];
};

test('a question card closed with its x: the row says Declined and Interrupted follows, as the page writes them', () => {
  assert.match(PAGE, /close\.title = 'Cancel';/, "the card's x is named Cancel");
  assert.match(PAGE, /put\(entry\.askWords, declined \? 'Declined' : 'Answered'\)/, 'a cancelled question\'s row says Declined');
  assert.match(PAGE, /el\('span', 'interrupted-words', 'Interrupted'\)/, 'a stopped turn has the line Interrupted');
  const p = line(CLAUDE, 'After you submit, the conversation row');
  for (const w of ['`Cancel`', '`Declined`', '`Interrupted`']) assert.ok(p.includes(w), `the handbook names ${w}`);
  assert.ok(!p.includes('Dismissed'), 'and not Dismissed, which the page does not show');
});

test('a file request outside the conversation\'s folder: the handbook gives the line the card draws', () => {
  assert.match(PAGE, /`Outside the \$\{RC\.pathShown\(file\.outside\)\} folder\.`/);
  assert.ok(line(CLAUDE, 'A write request asks').includes('`Outside the <folder> folder.`'));
});

test('an answered "Switch to bypass permissions?": the handbook gives the lines the engine writes', () => {
  const src = read('src/engines/claude/program-dialogs.js');
  for (const w of ['`Stayed in ${', '`Switched to ${', " · couldn't switch to ${"]) assert.ok(src.includes(w), `the engine writes ${w}`);
  const p = line(CLAUDE, 'If Claude Code starts in auto mode in place of');
  for (const w of ['`Switched to <mode>`', '`Stayed in <mode>`', "` · couldn't switch to <mode>`"]) assert.ok(p.includes(w), `the handbook names ${w}`);
});

test('an untrusted folder: the handbook gives the words of the model and mode buttons and the mode\'s tooltip', () => {
  const src = read('chat/media/claude-start-pills.js');
  for (const [name, w] of [['UNKNOWN', 'Model'], ['PENDING_MODE', 'Mode'], ['PENDING_TIP', 'The mode shows when Claude Code is ready']]) {
    assert.ok(src.includes(`const ${name} = '${w}';`), `the page writes ${w}`);
  }
  const p = line(CLAUDE, 'If you choose **Don’t trust**');
  for (const w of ['`Model`', '`Mode`', '`The mode shows when Claude Code is ready`']) assert.ok(p.includes(w), `the handbook names ${w}`);
});

test('the Open diff sentence names the pages whose edit and write rows have the button: all but Codex', () => {
  assert.match(PAGE, /function opensDiff\(item, agent\) \{\n    return agent !== 'Codex' && /, 'every page but the Codex one opens a row\'s diff');
  const p = CHAT.filter((l) => l.includes('point at an open edit or write row'));
  assert.equal(p.length, 1, 'one paragraph says where Open diff is');
  assert.ok(p[0].includes('**Open diff**') && ['Claude Code', 'OpenCode', 'Antigravity'].every((a) => p[0].includes(a)) && !p[0].includes('Codex'), p[0]);
});
