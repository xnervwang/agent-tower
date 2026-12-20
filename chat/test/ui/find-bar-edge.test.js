// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The left edge of the Find in session bar (media/claude-find.css) on every agent's page: its row's left padding is
 * the page's own side, as the Claude Code panel's find row keeps max(16px, half of what is left of its column), so its
 * left edge is where the log's column starts: --chat-edge on a Claude Code or OpenCode page (claude-row-look.css),
 * --page-side on a Codex page (chat.css). Its right padding is left as it is, where the rows end.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => css.rulesOf(fs.readFileSync(path.join(ROOT, 'media', name), 'utf8'));
const FIND = read('claude-find.css');
const CHAT = css.rulesOf(chatText.style());
const ROW = read('claude-row-look.css');
const P = 'body[data-look="panel"]';

/* The four lengths of a padding shorthand, split at the spaces outside brackets. */
function sides(v) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of v) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ' ' && depth === 0) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

test("the bar's left padding is the page's side, the log column's left edge on each page", () => {
  const [top, right, bottom, left] = sides(css.of(FIND, '#claudeFind').padding);
  assert.equal(left, 'max(var(--chat-edge, var(--page-side)), calc((100% - var(--dock)) / 2))');
  assert.deepEqual([top, right, bottom], ['8px', 'calc(35px + var(--sb, 0px))', '8px'], 'its top, right and bottom as they were');
  /* A Claude Code or OpenCode page's log starts at --chat-edge, a Codex page's at --page-side. */
  assert.equal(css.of(ROW, `${P} #log`)['padding-left'], 'max(var(--chat-edge), calc((100% - var(--dock)) / 2))');
  assert.equal(css.of(CHAT, 'body #log')['padding-left'], 'max(var(--page-side), calc((100% - var(--dock)) / 2))');
  assert.equal(css.of(ROW, P)['--chat-edge'], '16px');
  assert.equal(css.of(CHAT, ':root')['--page-side'], '16px');
});
