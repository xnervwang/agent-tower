// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mode menu of a Claude Code or OpenCode page, laid out like the mode menu of the Claude Code panel's new look
 * (media/claude-menu-inks.css, the head's keys in media/chat.js renderModeMenu). "Mode" and the keys share one line as
 * high as the menu's lines (the chat's size plus 5px), with 4px above and below, on one baseline. The keys are at 0.85
 * of the chat's size and weight 400, with a space between them; each key has a border with 4px corners, is 1.35 times
 * its text high and at least 1.55em wide. The check of the mode in use is 16px wide and that mode's line runs on under
 * it, so that the line is as wide as another mode's, broken where it reads best. A Codex page keeps Codex's menu.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const INKS = rulesOf(read('claude-menu-inks.css'));
const BASE = rulesOf(read('chat.css'));
const PAGE = read('chat.js');
const CC = 'body:not([data-agent="Codex"])';
const set = (selector) => {
  assert.ok(INKS.some((r) => r.selector === selector), `${selector}: in claude-menu-inks.css`);
  return of(INKS, selector);
};

test('the head: "Mode" and the keys on one line of the menu\'s height, 4px over and under, on one baseline', () => {
  const head = set(`${CC} .mode-menu-head`);
  assert.deepEqual([head['align-items'], head.padding, head['line-height']], ['baseline', '4px 12px', 'calc(var(--vscode-chat-font-size, 13px) + 5px)']);
  assert.deepEqual([head['font-size'], head['font-weight']], ['calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', '500'], '"Mode" as before');
  assert.deepEqual(of(BASE, '.mode-menu-head').padding, '6px 12px 4px', 'chat.css\'s, which this one replaces');
  assert.ok(at('claude-menu-inks.css') > at('chat.css'));
});

test('the keys at 0.85 of the chat\'s size and weight 400, with a space between them, each 1.35 times its text high with 4px corners', () => {
  const keys = set(`${CC} .mode-menu-keys`);
  assert.deepEqual(keys, { display: 'inline', 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 0.85)', 'font-weight': '400' });
  const kbd = set(`${CC} .mode-menu-keys kbd`);
  assert.deepEqual([kbd.display, kbd['box-sizing'], kbd['min-width'], kbd.padding, kbd['border-radius'], kbd['line-height'], kbd['text-align'], kbd['vertical-align']],
    ['inline-block', 'border-box', '1.55em', '0 4px', '4px', '1.35', 'center', 'baseline']);
  assert.deepEqual([kbd['font-weight'], kbd.color], ['500', 'var(--cc-menu-quiet)'], 'their weight and ink as before');
  assert.match(PAGE, /keys\.append\(el\('kbd', null, 'Shift'\), document\.createTextNode\(' '\), el\('kbd', null, 'Tab'\), document\.createTextNode\(' to switch'\)\);/,
    'a space between the keys, as the panel writes them');
});

test('the line of the mode in use runs on under its check, broken where it reads best', () => {
  assert.equal(set(`${CC} .mode-menu .mode-row .menu-desc`)['text-wrap'], 'pretty');
  const gap = of(BASE, '.mode-menu .mode-row').gap;
  const check = of(BASE, '.mode-row > .codicon-check');
  assert.equal(gap, '10px', 'the row\'s gap before the check');
  assert.equal(check.color, 'var(--at-ink-strong)');
  assert.deepEqual(set(`${CC} .mode-menu .mode-row > .codicon-check`), { flex: 'none', width: '16px', 'text-align': 'center' }, 'the check 16px wide, as the panel\'s');
  /* On these pages the row's gap is the panel's 8px (claude-menu-inks.css), not chat.css's: the line runs on under the
     check and that gap, to the row's padding, and no further. */
  assert.equal(set(`${CC} .mode-menu .mode-row`).gap, '8px', 'the gap before the check on these pages');
  const line = set(`${CC} .mode-menu .mode-row.current .menu-desc`);
  assert.equal(line['margin-inline-end'], '-24px', 'the 8px gap and the 16px check');
  assert.equal(line['margin-right'], undefined, 'and no margin of the gap chat.css gives other pages');
});
