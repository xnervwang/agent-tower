// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Enter with the slash menu open: the highlighted command runs only when the user moved the highlight to it
 * or typed its whole name; otherwise the text goes as typed, so that a command the menu matches only by part of its
 * name or by its description is not run in its place.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

const COMMANDS = [
  { name: 'update-config', description: 'Configure settings.json: hooks, permissions, env' },
  { name: 'hooks-check', description: 'Check the hooks' },
  { name: 'compact', description: 'Compact the conversation' },
  { name: 'Review', description: 'Review the changes' },
];

test('Enter sends what was typed when no command was chosen or named in full', () => {
  const items = C.filterCommands(COMMANDS, 'hooks');
  assert.deepEqual(items.map((c) => c.name), ['hooks-check', 'update-config'], 'the menu still offers both');
  assert.deepEqual(C.slashEnter({ items, index: 0, query: 'hooks', moved: false }), { send: true }, 'a match by part of a name is not run');
  const byWords = C.filterCommands(COMMANDS, 'permissions');
  assert.deepEqual(C.slashEnter({ items: byWords, index: 0, query: 'permissions', moved: false }), { send: true }, 'nor one by its description');
  assert.deepEqual(C.slashEnter({ items: [], index: 0, query: 'x', moved: false }), { send: true });
});

test('Enter sends an agent\'s command typed in full, runs a page command typed in full, and takes the one the highlight was moved to', () => {
  const items = C.filterCommands(COMMANDS, 'comp');
  assert.deepEqual(C.slashEnter({ items: C.filterCommands(COMMANDS, 'compact'), index: 0, query: 'compact', moved: false }), { send: true }, 'the agent runs /compact');
  const page = C.slashItems(COMMANDS, [{ name: 'archive', description: 'Archive this conversation' }, { name: 'Review', description: 'here' }], 'archive');
  assert.deepEqual(C.slashEnter({ items: page, index: 0, query: 'archive', moved: false }), { pick: 0 }, 'a page command runs here');
  const both = C.slashItems(COMMANDS, [{ name: 'Fork', description: 'Fork it' }], 'fork');
  assert.deepEqual(C.slashEnter({ items: both, index: 0, query: 'FORK', moved: false }), { pick: 0 }, 'in any case');
  assert.deepEqual(C.slashEnter({ items, index: 0, query: 'comp', moved: true }), { pick: 0 }, 'chosen with the arrow keys');
  const two = C.filterCommands(COMMANDS, 'hooks');
  assert.deepEqual(C.slashEnter({ items: two, index: 1, query: 'hooks', moved: true }), { pick: 1 });
  assert.deepEqual(C.slashEnter({ items: two, index: 5, query: 'hooks', moved: true }), { send: true }, 'a highlight past the list runs nothing');
});

test('the page sends the typed text on Enter, moves the highlight with the arrow keys, and Tab still completes', () => {
  assert.match(PAGE, /if \(menu\.kind === 'slash' && e\.key === 'Enter'\) \{\n\s*const how = C\.slashEnter\(\{ items: menu\.items, index: menu\.index, query: menu\.token\.query, moved: menu\.moved \}\);\n\s*if \(how\.send\) \{ closeMenu\(\); submit\(\); return; \}\n\s*accept\(how\.pick\);/);
  assert.match(PAGE, /menu\.index = menu\.index < 0 \? \(e\.key === 'ArrowDown' \? 0 : n - 1\) : \(menu\.index \+ \(e\.key === 'ArrowDown' \? 1 : n - 1\)\) % n;\n\s*menu\.moved = true;/,
    'with no row lit, Down lights the first and Up the last');
  assert.match(PAGE, /const keep = menu && menu\.kind === 'slash' && menu\.token\.query === slash\.query \? menu\.items\[menu\.index\] : null;/, 'typing more lets the highlight go');
  assert.match(PAGE, /const moved = !!\(keep && menu\.moved && kept >= 0\);\n\s*menu = \{ kind: 'slash', items, index, token: slash, moved \};/);
  assert.equal(C.enterAction({ key: 'Tab', menu: true }), 'accept');
  assert.match(PAGE, /accept\(menu\.index >= 0 \? menu\.index : menu\.kind === 'slash' && first && typeof first\.toggle !== 'boolean' && !first\.action \? 0 : -1\);\n\s*return;\n\s*\}/,
    'Tab, and Enter in the other menus, take the highlighted item, Tab the first slash command with none lit');
});
