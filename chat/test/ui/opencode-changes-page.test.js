// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's Review changes button (media/opencode-changes.js): what it shows and says before its changes are
 * counted, once counted, when none were found, while it counts and once a later turn may have changed more; and that
 * chat.js makes it for an OpenCode page only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buttonOf } = require('../../media/opencode-changes');

const AT = new Date(2026, 11, 19, 14, 5).getTime();

test('hidden until the host says to show it', () => {
  assert.equal(buttonOf(null), null);
  assert.equal(buttonOf({ shown: false, totals: { count: 2, added: 1, removed: 1 } }), null);
});

test('before the changes are counted: the Changes mark alone, saying they are counted when opened', () => {
  const b = buttonOf({ shown: true, totals: null });
  assert.deepEqual([b.mark, b.files, b.added, b.removed, b.label, b.stale, b.busy], [true, '', '', '', 'Review changes', false, false]);
  assert.equal(b.title, 'Review changes: OpenCode counts this conversation\'s changes when you open them.');
});

test('once counted: +N and −M, named after the changes, with the time they were counted', () => {
  const b = buttonOf({ shown: true, totals: { count: 3, added: 1200, removed: 2 }, at: AT });
  assert.deepEqual([b.mark, b.files, b.added, b.removed], [false, '', '+1.2k', '−2']);
  assert.equal(b.label, 'Review changes: 3 files, 1,200 lines added, 2 lines removed');
  assert.equal(b.title, 'Review changes: 3 files, 1,200 lines added, 2 lines removed. Counted at 14:05.');
  const one = buttonOf({ shown: true, totals: { count: 1, added: 1, removed: 0 }, at: AT });
  assert.deepEqual([one.added, one.removed, one.label], ['+1', '', 'Review changes: 1 file, 1 line added']);
  const none = buttonOf({ shown: true, totals: { count: 2, added: 0, removed: 0 }, at: AT });
  assert.deepEqual([none.files, none.added, none.removed], ['2 files', '', '']);
});

test('figures counted before the latest turn say so', () => {
  const b = buttonOf({ shown: true, totals: { count: 1, added: 3, removed: 0 }, at: AT, stale: true });
  assert.equal(b.stale, true);
  assert.equal(b.title, 'Review changes: 1 file, 3 lines added. Counted at 14:05, before the latest turn: click to count again.');
});

test('no changes found: the mark, with why and when', () => {
  const b = buttonOf({ shown: true, totals: { count: 0, added: 0, removed: 0 }, at: AT, note: 'No changes to show for this conversation.' });
  assert.deepEqual([b.mark, b.label], [true, 'Review changes']);
  assert.equal(b.title, 'No changes to show for this conversation (counted at 14:05). Click to count again.');
  const off = buttonOf({ shown: true, totals: { count: 0, added: 0, removed: 0 }, at: AT, note: 'OpenCode took no snapshots of this conversation’s folder, so its changes can’t be shown. OpenCode takes them only in a Git repository.' });
  assert.equal(off.title, 'OpenCode took no snapshots of this conversation’s folder, so its changes can’t be shown. OpenCode takes them only in a Git repository (counted at 14:05). Click to count again.');
});

test('while it counts, it says so and is busy', () => {
  assert.deepEqual([buttonOf({ shown: true, totals: null, reading: true }).busy, buttonOf({ shown: true, totals: null, reading: true }).title], [true, 'Counting the changes…']);
  const again = buttonOf({ shown: true, totals: { count: 1, added: 1, removed: 0 }, at: AT, reading: true });
  assert.deepEqual([again.busy, again.title], [true, 'Review changes: 1 file, 1 line added. Counting them again…']);
});

test('chat.js makes it for an OpenCode page only, and hands it its messages', () => {
  const chat = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(chat, /const OCC = AGENT === 'OpenCode' && window\.OpenCodeChanges \? window\.OpenCodeChanges\.create\(/);
  assert.match(chat, /if \(OCC && OCC\.handles\(m\.type\)\) \{ OCC\.onMessage\(m\); return; \}/);
});
