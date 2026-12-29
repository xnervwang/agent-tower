// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files an OpenCode rewind would put back, listed before anything is staged (src/engines/opencode/index.js): the
 * staging says `counted: false`, as it knows the files but not their lines, so the choice says how many files go back
 * and lists them, with no count of lines (src/host/rewind.js fileLines). On the page that line is about the code, as
 * the line of counts is, and hides with the files while a choice that leaves the code is picked (media/chat.js
 * askDetail).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const chatText = require('./page-text');
const rewinding = require('../../src/host/rewind');

const PAGE = chatText.script();
const listedOnly = (files) => ({ messageId: 'm1', tracked: true, counted: false, files: files.map((file) => ({ file })), restored: false, modes: ['both', 'conversation'] });

test('a staging that lists the files without their lines says how many files go back, lists them, and gives no count of lines', () => {
  assert.deepEqual(rewinding.fileLines(listedOnly(['rewind-me.txt', 'notes.txt'])), [
    '2 files will go back to how they were before this message:', '  rewind-me.txt', '  notes.txt',
    'These files are replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.']);
  assert.deepEqual(rewinding.fileLines(listedOnly(['notes.txt'])).slice(0, 2), ['1 file will go back to how it was before this message:', '  notes.txt']);
  const page = rewinding.choicePage({ modes: ['both', 'conversation'], staged: listedOnly(['a.txt']) });
  assert.deepEqual(page.choices.map((c) => [c.label, c.picked]), [['Code and conversation', true], ['Conversation only', false]]);
  assert.doesNotMatch(page.detail, /lines? will be (removed|added)/, 'no count of lines it does not know');
  assert.match(page.detail, /^1 file will go back to how it was before this message:\n {2}a\.txt\n/);
});

test('on the page that line belongs to the code, and hides with the files while Conversation only is picked', () => {
  const from = PAGE.indexOf('  const ASK_COUNTS = ');
  const to = PAGE.indexOf('\n  /* Shows the lines about the files only while the choice picked takes the code back. */', from);
  assert.ok(from > 0 && to > from, 'the page has its patterns and askDetail');
  const el = (tag, cls, text) => {
    const classes = new Set(String(cls || '').split(/\s+/).filter(Boolean));
    const node = { tag, textContent: text || '', children: [], classList: { add: (c) => classes.add(c), contains: (c) => classes.has(c) }, append: (...xs) => { node.children.push(...xs); } };
    return node;
  };
  const document = { createTextNode: (t) => ({ textContent: t }) };
  const askDetail = new Function('el', 'document', `${PAGE.slice(from, to)}\nreturn askDetail;`)(el, document);
  const blocks = askDetail(['2 files will go back to how they were before this message:', '  rewind-me.txt', '  notes.txt',
    'These files are replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.'].join('\n'));
  assert.deepEqual(blocks.map((b) => [b.tag, b.classList.contains('ask-code')]), [['p', true], ['div', true], ['div', true]],
    'the line saying how many files go back, the files and the warning are all hidden while a choice leaves the code');
});
