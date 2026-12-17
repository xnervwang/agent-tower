// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An edit or a write Claude Code runs with no request (accept edits, auto mode) has, before its result comes, the
 * count of its change (a write the count of its lines) at its row's right with the caret after it, the row closed until
 * clicked, as the Claude Code panel's row has then (media/chat.js `unasked`, claude-ended-fold.js counts). A row whose
 * request waits keeps what it had; other pages keep theirs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const change = { kind: 'edit', rows: [{ k: '-', t: 'a', o: 1 }, { k: '+', t: 'b', n: 1 }] };

test('such a row counts its change and folds it, as one whose card was answered does', () => {
  assert.equal(EF.counts({ counted: true, lines: false, freed: false, change }), true, 'an edit\'s figures');
  assert.equal(EF.counts({ counted: false, lines: true, freed: true, change: { kind: 'write', rows: [{ k: '+', t: 'x', n: 1 }] } }), true,
    'a write\'s lines, once the row is as free as one with no request');
  assert.equal(EF.counts({ counted: false, lines: true, freed: false, change: { kind: 'write', rows: [{ k: '+', t: 'x', n: 1 }] } }), false,
    'not where it is held');
  assert.equal(EF.counts({ counted: true, freed: true, change: { kind: 'edit', rows: [] } }), false, 'nor with no lines');
});

test('the page counts a running edit or write with no request on a Claude Code page, and frees its row for the caret', () => {
  assert.match(PAGE, /const unasked = AGENT === 'Claude Code' && item\.state === 'running' && !item\.permissionItem && !card && !freed;/);
  assert.match(PAGE, /else if \(\(freed \|\| unasked\) && change\) changeLabel\(entry\.state, change\);/);
  assert.match(PAGE, /lines: !!lines, freed: freed \|\| unasked, change \}\), entry\.open\);/);
  const order = ['else if (lines) entry.state.textContent = lines;', 'else if ((freed || unasked) && change)', "else if (item.state === 'running') entry.state.textContent = '';"]
    .map((x) => PAGE.indexOf(x));
  assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2], 'a write keeps its lines; the count before a running row\'s empty word');
});

test('such a row opens on its own once its call has run 3.2 seconds with no result; the wait ends with the result', () => {
  const at = PAGE.indexOf('if (unasked && change && !entry.shownOnce && !entry.unaskedWait) {');
  assert.ok(at > 0);
  const block = PAGE.slice(at, PAGE.indexOf("} else if (!unasked && entry.unaskedWait) { clearTimeout(entry.unaskedWait); entry.unaskedWait = null; }", at));
  assert.match(block, /}, 3200\);$/m, 'after 3.2 seconds');
  assert.match(block, /if \(!now \|\| now\.state !== 'running' \|\| now\.permissionItem \|\| entry\.shownOnce \|\| entry\.open\) return;/,
    'not once the call has its result, a request, or the row was opened');
  assert.match(block, /setOpen\(entry, true\);\n\s+fill\(entry, now\);/, 'opened and drawn as a click opens it');
  assert.ok(PAGE.indexOf("} else if (!unasked && entry.unaskedWait)", at) > at, 'cleared once the row is no longer such a row');
});
