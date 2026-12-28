// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the window step mode-menu-rows (test/vscode/chat/lib/mode-menu-rows.js) judges the heights of the mode menu's
 * keys and of a Claude Code menu with its five modes (the panel's four and Bypass permissions): at one page pixel to a
 * screen pixel as plainly as before (a key 16.92px high within half a pixel, the menu 254px within a pixel), and in a
 * window zoomed out to 1.44 page pixels a screen pixel with each 1px edge drawn one screen pixel wide, so that a key read
 * 17.775px high and a menu read 255.27px high there pass; and that the keys stay inside the menu's head, clear of the first mode, at either scale.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const LIB = path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib');
const { checkMenu, menuHigh } = require(path.join(LIB, 'mode-menu-rows.js'));

const MODES = ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'];

/* A read of a Claude Code menu at 13px as readModeMenu gives one: one screen pixel `screen` page pixels, each key
   `key` high starting `drop` under the head's top, the head 26.4px high, each mode 43px high under it. */
function read({ screen = 1, key = 16.9175, drop = 4.5, menu = 254 } = {}) {
  const top = 500;
  const head = { top: top + 5, bottom: top + 5 + 26.4 };
  const rows = MODES.map((mode, i) => {
    const y = head.bottom + 43 * i;
    return {
      mode, current: mode === 'auto', off: false,
      box: { left: 10, top: y, right: 370, bottom: y + 43, width: 360, height: 43 },
      pad: [5, 7, 5],
      name: { size: 13, line: 18 },
      desc: { text: 'a line', size: 11.05, line: 15, box: { left: 40, top: y + 23, right: 363, bottom: y + 38, width: 323, height: 15 }, lines: 1 },
    };
  });
  const kbd = { height: key, top: head.top + drop, bottom: head.top + drop + key, size: 11.05, weight: '500', radius: '4px' };
  return {
    agent: 'Claude Code', chat: 13, screen, pill: null,
    menu: {
      box: { left: 0, top, right: 376, bottom: top + menu, width: 376, height: menu },
      head: { box: { left: 0, top: head.top, right: 376, bottom: head.bottom, width: 376, height: 26.4 }, pad: [4, 4] },
      title: { size: 12, weight: '500', line: 18 },
      keys: { size: 11.05, weight: '400', text: 'Shift Tab to switch' },
      kbds: [kbd, { ...kbd }],
      rows,
    },
  };
}

/* The failed checks of checkMenu on read `x`. */
function failed(x) {
  const out = [];
  checkMenu((ok, what) => { if (!ok) out.push(what); return ok; }, x, 'Claude Code');
  return out;
}

test('at one page pixel to a screen pixel the keys and the menu are judged as before', () => {
  assert.deepEqual(failed(read()), []);
  assert.equal(menuHigh(read().menu.box, 1), true);
  assert.equal(menuHigh(read({ menu: 255.1 }).menu.box, 1), false);
  assert.deepEqual(failed(read({ key: 17.5 })), ['Claude Code: each key 16.92px high at weight 500 with 4px corners']);
  assert.deepEqual(failed(read({ key: 17.775 })), ['Claude Code: each key 16.92px high at weight 500 with 4px corners']);
  assert.equal(menuHigh(read({ menu: 255.27 }).menu.box, 1), false);
});

test('zoomed out to 1.44 page pixels a screen pixel, the keys and the menu read on the macOS runners pass', () => {
  assert.deepEqual(failed(read({ screen: 1.44, key: 17.775001525878906 })), []);
  assert.equal(menuHigh(read({ menu: 255.26502990722656 }).menu.box, 1.44), true);
  assert.deepEqual(failed(read({ screen: 1.44, key: 19.5 })), ['Claude Code: each key 16.92px high at weight 500 with 4px corners']);
  assert.equal(menuHigh(read({ menu: 256.5 }).menu.box, 1.44), false);
});

test('a key out of the head, or a head over the first mode, fails at either scale', () => {
  const low = 'Claude Code: the keys inside the head, which is clear of the first mode';
  assert.deepEqual(failed(read({ drop: 12 })), [low]);
  assert.deepEqual(failed(read({ screen: 1.44, key: 17.775, drop: 12 })), [low]);
  const over = read();
  over.menu.rows.forEach((r) => { r.box.top -= 3; r.box.bottom -= 3; });
  assert.deepEqual(failed(over), [low]);
});
