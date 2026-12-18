// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bookmarks of a conversation whose last page is closed are kept in the global state, named by the records their
 * replies follow (src/ui/fork-marks.js), and given to the page it opens in next (chat/index.js closedMarks): a tab
 * closed and the conversation opened again, in this window or another, or after a reload, has its bookmarks again.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const forkMarks = require('../../src/ui/fork-marks');

const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test('the last page of a conversation closed keeps its bookmarks, and the next page made for it is given them', () => {
  assert.match(HOST, /if \(!\[\.\.\.chats\]\.some\(\(c\) => c !== chat && !c\.disposed && c\.conversation === conv\)\) closedMarks\.keep\(conv\.id, chat\);\n\s*chats\.delete\(chat\);/,
    'kept when no other page of the conversation is open, before the page leaves the window\'s list');
  const made = HOST.indexOf('const chat = new ChatPanel({');
  const given = HOST.lastIndexOf('if (!twinFirst) closedMarks.give(conv.id);', made);
  assert.ok(given > 0 && given < made, 'given before the page is made, which takes them (chat-panel.js forkMarks.take), unless another page of it is open');
  assert.match(HOST, /const CLOSED_MARKS = 'agentTower\.chat\.closedBookmarks';/);
  assert.match(HOST, /if \(marks\.length\) all\[id\] = marks;/, 'a page closed with none forgets those kept before');
});

test('what is kept is what fork-marks gives a page again', () => {
  const marks = [{ messageId: 'msg_1', nth: 0 }, { messageId: 'msg_2', nth: 1 }];
  forkMarks.hold('ses_closed', marks);
  assert.deepEqual(forkMarks.take('ses_closed'), marks);
  assert.equal(forkMarks.take('ses_closed'), null, 'once');
});
