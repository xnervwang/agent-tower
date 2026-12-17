// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Settings row of a Claude Code conversation's command menu is named Extension settings, as the panel's new look
 * names it, and is found and lit by the panel's other name for it, General config: /general lights it, so that Enter
 * opens the extension's settings instead of sending the words.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../media/composer.js');

const PAGE = [{ name: 'extension-settings', description: "Open Agent Tower's settings" },
  { name: 'focus', description: 'Show only your prompts' }];
const how = { agentName: 'Claude Code' };
const items = (q) => C.slashItems([], PAGE, q, how);

test('/general lists Extension settings first and lights it, as the panel lights a row found by its other name', () => {
  for (const q of ['general', 'General', 'general c', 'general-config', 'config']) {
    const list = items(q);
    assert.equal(list[0] && list[0].label, 'Extension settings', `${q}: the row is listed first`);
    assert.equal(C.slashLit(list, q, how), true, `${q}: the row is lit`);
    assert.deepEqual(C.slashEnter({ items: list, index: 0, query: q }), { pick: 0 }, `${q}: Enter takes the row`);
  }
});

test('its own name still lights it, and words that only come near it do not', () => {
  for (const q of ['ext', 'Extension', 'settings']) assert.equal(C.slashLit(items(q), q, how), true, q);
  assert.equal(C.slashLit(items('genrl'), 'genrl', how), false, 'a letter missing is no good match');
  assert.equal(C.slashLit(items('general'), 'general', { ...how, around: true }), false, 'none while the box holds other words');
});

test('the row reads as the new look shows it: Extension settings, with no note beside it', () => {
  const row = items('').find((c) => c.name === 'extension-settings');
  assert.equal(row.section, 'Settings');
  assert.equal(row.label, 'Extension settings');
  assert.equal(row.note, undefined);
});
