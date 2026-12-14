// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a reply which names its own conversation does not link it: the page leaves its conversation out of the
 * names it links by the conversation's id alone, as the list may give that conversation under another source id.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const KIT = require('../../media/kit.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const SELF = '01a27100-0000-7000-8000-00000000c0de';
const OTHER = '02b38200-0000-7000-8000-00000000f00d';

test('the conversation of the reply is not among the names linked, under whatever source id the list gives it', () => {
  const list = [
    { sourceId: 'codex', sessionId: SELF, title: 'Import bank statements', lastActiveAt: 2 },
    { sourceId: 'codex', sessionId: OTHER, title: 'Budget check with Codex-only items', lastActiveAt: 1 },
  ];
  const ix = KIT.mentionIndex(list, { sessionId: SELF.toUpperCase(), title: 'Import bank statements' });
  assert.equal(ix.ids[SELF], undefined, 'not its id');
  assert.equal(ix.short[SELF.slice(0, 8)], undefined, 'nor its first eight characters');
  assert.ok(ix.ids[OTHER], 'the other conversation still is');
  assert.ok(ix.short[OTHER.slice(0, 8)]);
  const bySource = KIT.mentionIndex(list, { sourceId: 'this-window', sessionId: SELF });
  assert.ok(bySource.ids[SELF], 'matched by its source id too, a different one would leave it in');
  assert.match(PAGE, /KIT\.mentionIndex\(list, \{ sessionId: self\.sessionId, title: head \? head\.title : '' \}\)/);
});
