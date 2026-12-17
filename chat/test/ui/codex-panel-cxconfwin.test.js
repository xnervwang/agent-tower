// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two window steps on Windows. The reply image step (test/vscode/chat/lib/cx-replyimg.js) finds each image's
 * box on a Codex page by the path the page writes for it, which for a Windows drive path is written with forward
 * slashes. The approval menu step (test/vscode/chat/lib/cx-apprmenu.js, lib/cx-apprmenu-width.js) wants the menu as
 * wide as Codex's own for the same words in the window's font, since Codex's menu has no width of its own and follows
 * the font, rather than the 408 pixels its words make in Linux's font.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const markdownit = require('markdown-it');
const C = require('../../media/composer.js');
const replyimg = require('../../../test/vscode/chat/lib/cx-replyimg.js');
const CW = require('../../../test/vscode/chat/lib/cx-apprmenu-width.js');

const STEP = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'cx-apprmenu.js'), 'utf8');

/* The page's markdown, as media/chat.js makes it. */
const md = markdownit({ html: false, linkify: true, breaks: true });

/* Each image of reply text `text` by its alt, with the path the page keeps for it: the text with its drive paths' slashes
   turned (C.driveSlashes), drawn as markdown, each <img>'s src decoded as media/chat.js placeImages decodes it. That path
   is the title of the box drawn in the image's place. */
function pagePaths(text) {
  const html = md.render(C.driveSlashes(text));
  const out = {};
  for (const m of html.matchAll(/<img src="([^"]*)" alt="([^"]*)"/g)) {
    let src = m[1].replace(/&amp;/g, '&');
    try { src = decodeURI(src); } catch (_) { /* as written */ }
    out[m[2]] = src;
  }
  return out;
}

test("the reply image step finds each box by the path the page writes, a Windows drive path's with forward slashes", () => {
  const folder = 'C:\\w\\a\\104827-b3\\agent-tower-chat-ui-NYqx5W\\ws';
  const files = { small: path.win32.join(folder, 'replyimg-small.png'), big: path.win32.join(folder, 'replyimg-big.png'), noise: path.win32.join(folder, 'replyimg-noise.png') };
  const reply = replyimg.viewOf(Date.now(), files).items.find((i) => i.kind === 'text');
  const shown = pagePaths(reply.text);
  assert.equal(shown['big picture'], 'C:/w/a/104827-b3/agent-tower-chat-ui-NYqx5W/ws/replyimg-big.png');
  assert.equal(shown.noise, 'C:/w/a/104827-b3/agent-tower-chat-ui-NYqx5W/ws/replyimg-noise.png');
  /* What the page read on Windows: each box under the path it writes, none under the alt. */
  const got = {
    'small square': { drawn: true, w: 8 },
    [shown['big picture']]: { drawn: false, text: 'The file is 8.8 MB, over the 8 MB limit for images.' },
    [shown.noise]: { drawn: false, text: 'The file is 8.6 MB, over the 8 MB limit for images.' },
  };
  assert.equal(typeof replyimg.shownPath, 'function');
  assert.equal(replyimg.shownPath(files.big), shown['big picture']);
  assert.equal(replyimg.shownPath(files.noise), shown.noise);
  assert.deepEqual(got[replyimg.shownPath(files.big)], { drawn: false, text: 'The file is 8.8 MB, over the 8 MB limit for images.' });
  assert.deepEqual(got[replyimg.shownPath(files.noise)], { drawn: false, text: 'The file is 8.6 MB, over the 8 MB limit for images.' });
  assert.equal(got[files.big], undefined, 'the path as written with backslashes names no box');
});

test('the reply image step keeps a Linux or macOS path as it is, as the page does', () => {
  const folder = '/tmp/agent-tower-chat-ui-abc/ws';
  const files = { small: path.posix.join(folder, 'replyimg-small.png'), big: path.posix.join(folder, 'replyimg-big.png'), noise: path.posix.join(folder, 'replyimg-noise.png') };
  const shown = pagePaths(replyimg.viewOf(Date.now(), files).items.find((i) => i.kind === 'text').text);
  assert.equal(replyimg.shownPath(files.big), files.big);
  assert.equal(shown['big picture'], files.big);
  assert.equal(replyimg.shownPath(files.noise), shown.noise);
});

/* The menu's words on one line in Linux's window font, as the step reads them at 541: the four widths Codex's own page
   gives on one line (its descriptions 290.5, 280.2 and 361.6, Learn more 68.4) are the same. */
const LINUX = Object.freeze({ title: 243.9, learn: 68.4, rows: [
  { name: 97.9, desc: 290.5, current: true }, { name: 93.1, desc: 280.2, current: false }, { name: 64.8, desc: 361.6, current: false }] });
/* The same words in a font an eighth narrower. */
const NARROWER = Object.freeze({ title: LINUX.title * 0.875, learn: LINUX.learn * 0.875,
  rows: LINUX.rows.map((r) => ({ name: r.name * 0.875, desc: r.desc * 0.875, current: r.current })) });

test("Codex's approval menu from its words in Linux's font is its 407.6 at 541, Full access's description the widest line", () => {
  assert.equal(CW.codexMenuWidth(LINUX, 541), 407.6);
  assert.equal(CW.CODEX_WORDS.rows.map((r) => r.name).join(', '), 'Ask for approval, Approve for me, Full access');
  assert.equal(CW.CODEX_WORDS.rows[2].desc, 'Unrestricted access to the internet and any file on your computer');
  assert.ok(CW.aboutCodexWidth(407.6, LINUX, 541));
  /* Narrower than the page allows, it stops at the page less 16px. */
  assert.equal(CW.codexMenuWidth(LINUX, 262), 246);
});

test("Codex's approval menu follows the font: in a narrower one it is as much narrower, and a menu kept at 408 is not as Codex's", () => {
  const w = CW.codexMenuWidth(NARROWER, 541);
  assert.equal(w, Math.round((46 + 361.6 * 0.875) * 10) / 10);
  assert.ok(CW.aboutCodexWidth(361.5, NARROWER, 541), `361.5 is within 12 of ${w}`);
  assert.equal(CW.aboutCodexWidth(408, NARROWER, 541), false);
});

test('the approval menu step judges its width at 541 against Codex\'s for the words in the window\'s font, not a fixed 408', () => {
  assert.doesNotMatch(STEP, /Math\.abs\(m\.w - 408\)/);
  assert.match(STEP, /const words = await chat\.evaluate\(CW\.readWords, CW\.CODEX_WORDS\);/);
  assert.match(STEP, /check\(CW\.aboutCodexWidth\(m\.w, words, m\.page\) && rows\.every\(\(r\) => Math\.abs\(r\.h - 38\) <= 1\)/);
  assert.match(String(CW.readWords), /font-family: var\(--vscode-font-family\)/);
});
