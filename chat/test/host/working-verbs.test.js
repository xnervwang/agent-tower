// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The working line's words (chat/src/host/working-verbs.js): agentTower.chat.spinnerVerbs combined with the built-in
 * "Working" as Claude Code combines its spinnerVerbs, and Claude Code's own setting for a Claude Code conversation while
 * Agent Tower's lists none.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const W = require('../../src/host/working-verbs');

test('append adds the words to "Working", replace shows only them, and nothing listed keeps "Working"', () => {
  assert.deepEqual(W.verbsFor({ setting: { mode: 'append', verbs: ['Pondering', 'Brewing'] }, engine: 'opencode' }), ['Working', 'Pondering', 'Brewing']);
  assert.deepEqual(W.verbsFor({ setting: { verbs: ['Pondering'] }, engine: 'codex' }), ['Working', 'Pondering'], 'append when no mode is given');
  assert.deepEqual(W.verbsFor({ setting: { mode: 'replace', verbs: ['Pondering'] }, engine: 'codex' }), ['Pondering']);
  assert.deepEqual(W.verbsFor({ setting: { mode: 'replace', verbs: [] }, engine: 'codex' }), ['Working']);
  assert.deepEqual(W.verbsFor({}), ['Working']);
});

test('the words are trimmed, kept once, short and few; others are dropped', () => {
  const long = 'x'.repeat(W.MAX_LENGTH + 1);
  assert.deepEqual(W.clean({ mode: 'replace', verbs: ['  Pondering\n', 'Pondering', '', 7, null, long, 'Mulling   over'] }),
    { mode: 'replace', verbs: ['Pondering', 'Mulling over'] });
  assert.equal(W.clean({ verbs: Array.from({ length: 150 }, (_, i) => `w${i}`) }).verbs.length, W.MAX_VERBS);
  assert.deepEqual([W.clean(null), W.clean({ verbs: 'Pondering' }), W.clean({ mode: 'replace' })], [null, null, null]);
});

test("a Claude Code conversation takes Claude Code's spinnerVerbs while Agent Tower's setting lists none", () => {
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'working-verbs-'));
  try {
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ model: 'opus', spinnerVerbs: { mode: 'replace', verbs: ['Clauding'] } }));
    const claudeSetting = () => W.claudeSetting(config);
    assert.deepEqual(W.verbsFor({ setting: { mode: 'append', verbs: [] }, engine: 'claude', claudeSetting }), ['Clauding']);
    assert.deepEqual(W.verbsFor({ setting: { mode: 'append', verbs: ['Mine'] }, engine: 'claude', claudeSetting }), ['Working', 'Mine'], 'its own setting wins');
    assert.deepEqual(W.verbsFor({ setting: undefined, engine: 'codex', claudeSetting }), ['Working'], 'only for Claude Code conversations');
    fs.writeFileSync(path.join(config, 'settings.json'), '{ not json');
    assert.deepEqual([W.claudeSetting(config), W.claudeSetting(path.join(config, 'none'))], [null, null]);
    assert.deepEqual(W.verbsFor({ engine: 'claude', claudeSetting: () => { throw new Error('unreadable'); } }), ['Working']);
  } finally { fs.rmSync(config, { recursive: true, force: true }); }
});

test('listedFor gives only the words listed with their mode, for a Claude Code page to add to its own', () => {
  assert.deepEqual(W.listedFor({ setting: { mode: 'append', verbs: ['Pondering', ' Pondering '] } }), { mode: 'append', verbs: ['Pondering'] });
  assert.deepEqual(W.listedFor({ setting: { mode: 'replace', verbs: ['Only'] } }), { mode: 'replace', verbs: ['Only'] });
  assert.equal(W.listedFor({ setting: { mode: 'append', verbs: [] } }), null, 'none listed');
  assert.deepEqual(W.listedFor({ setting: null, engine: 'claude', claudeSetting: () => ({ mode: 'append', verbs: ['Herding cats'] }) }), { mode: 'append', verbs: ['Herding cats'] },
    "Claude Code's own setting while Agent Tower's lists none");
  assert.equal(W.listedFor({ setting: null, engine: 'codex', claudeSetting: () => ({ mode: 'append', verbs: ['x'] }) }), null);
  assert.deepEqual(W.verbsFor({ setting: { mode: 'append', verbs: ['Pondering'] } }), ['Working', 'Pondering'], 'the combined list stays as it was');
});
