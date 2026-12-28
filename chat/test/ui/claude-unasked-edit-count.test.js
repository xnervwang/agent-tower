// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An edit or a write Claude Code runs with no request (accept edits, auto mode) has, before its result comes, the
 * count of its change (a write the count of its lines) at its row's right with the caret after it, the row closed until
 * clicked, as the Claude Code panel's row has then (media/chat.js `unasked`, claude-ended-fold.js counts). A row whose
 * request waits keeps what it had; other pages keep theirs. That such a row opens on its own after a while is
 * claude-writing-fold.test.js's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const change = { kind: 'edit', rows: [{ k: '-', t: 'a', o: 1 }, { k: '+', t: 'b', n: 1 }] };

test('such a row counts its change and folds it, as one whose card was answered does', () => {
  assert.equal(EF.counts({ counted: true, lines: false, freed: false, change }), true, 'an edit\'s figures');
  assert.equal(EF.counts({ counted: false, lines: true, freed: false, waiting: false, change: { kind: 'write', rows: [{ k: '+', t: 'x', n: 1 }] } }), true,
    'a write\'s lines with no request waiting');
  assert.equal(EF.counts({ counted: false, lines: true, freed: false, waiting: true, change: { kind: 'write', rows: [{ k: '+', t: 'x', n: 1 }] } }), false,
    'not where its request holds it');
  assert.equal(EF.counts({ counted: true, freed: true, change: { kind: 'edit', rows: [] } }), false, 'nor with no lines');
});

test('the page counts a running edit or write with no request on a Claude Code page, and frees its row for the caret', () => {
  assert.match(PAGE, /const unaskedOf = hook\('runsUnasked'\);\n\s*const unasked = !!unaskedOf && unaskedOf\(item, card, freed\);/);
  assert.match(PAGE, /function runsUnasked\(item, card, freed\) \{\n\s*return item\.state === 'running' && !item\.permissionItem && !card && !freed;/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('runsUnasked'), null, 'a Claude Code page\'s hook, not an OpenCode page\'s');
  assert.match(PAGE, /else if \(\(freed \|\| unasked\) && change\) changeLabel\(entry\.state, change\);/);
  assert.match(PAGE, /EFOLD\.counts\(\{ counted: !!entry\.state\.querySelector\(':scope > :is\(\.n-add, \.n-del, \.n-lead\)'\), lines: !!lines, freed, waiting, change \}\)/,
    'the count written is a count that folds the change');
  const order = ['else if (lines) entry.state.textContent = lines;', 'else if ((freed || unasked) && change)', "else if (item.state === 'running') entry.state.textContent = '';"]
    .map((x) => PAGE.indexOf(x));
  assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2], 'a write keeps its lines; the count before a running row\'s empty word');
});
