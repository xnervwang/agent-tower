// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for /copy [N] and /export [file] (src/host/transcript.js), page commands that stand in for Claude Code's own,
 * which are commands of its terminal: they take the place of the agent's command of their name in the slash menu and
 * when typed with their words.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { replies, nthReply, exportPath } = require('../../src/host/transcript');
const C = require('../../media/composer.js');
const X = require('../../media/page-extras.js');

const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const ITEMS = [
  { id: 'i1', kind: 'user', turn: 't1', text: 'q1' }, { id: 'i2', kind: 'text', turn: 't1', phase: 'commentary', text: 'Looking.' },
  { id: 'i3', kind: 'tool', turn: 't1' }, { id: 'i4', kind: 'text', turn: 't1', text: 'First answer.' },
  { id: 'i5', kind: 'user', turn: 't2', text: 'q2' }, { id: 'i6', kind: 'text', turn: 't2', text: 'Second,' }, { id: 'i7', kind: 'text', turn: 't2', text: 'in two parts.' },
  { id: 'i8', kind: 'text', turn: 't3', text: '-', quiet: true },
];

test("/copy takes each turn's reply, without the narration between calls, latest first by number", () => {
  assert.deepEqual(replies(ITEMS), ['First answer.', 'Second,\n\nin two parts.'], 'a quiet reply is no reply');
  assert.equal(nthReply(ITEMS, 1), 'Second,\n\nin two parts.');
  assert.equal(nthReply(ITEMS, 2), 'First answer.');
  assert.equal(nthReply(ITEMS, 3), '');
  assert.equal(nthReply(ITEMS, 'x'), 'Second,\n\nin two parts.', 'no number is the latest');
});

test('/export writes the file named, in the conversation\'s folder, as Markdown', () => {
  assert.equal(exportPath('notes', '/w'), path.join('/w', 'notes.md'));
  assert.equal(exportPath('"talk.txt"', '/w'), path.join('/w', 'talk.txt'));
  assert.equal(exportPath('/tmp/a.md', '/w'), '/tmp/a.md');
  assert.equal(exportPath('', '/w'), '', 'no name: the save dialog');
  assert.equal(exportPath('a', ''), '');
});

test("a page command marked over stands in for the agent's of its name, in the menu and typed with its words", () => {
  const agent = [{ name: 'copy', description: "Claude Code's" }, { name: 'compact', description: '' }];
  const page = [{ name: 'copy', description: 'Copy the latest reply', args: true, over: true }, { name: 'compact', description: 'page one' }];
  const items = C.slashItems(agent, page, 'co');
  assert.deepEqual(items.map((c) => [c.name, c.page]), [['copy', true], ['compact', false]]);
  assert.deepEqual(X.typedPageCommand('/copy 2', page, agent), { name: 'copy', text: '2' });
  assert.equal(X.typedPageCommand('/compact', [{ name: 'compact', args: true }], agent), null, 'without over the agent\'s goes');
  assert.match(HOST, /\{ name: 'copy', description: 'Copy the latest reply, or with a number N the N-th latest', icon: 'copy', args: true, over: true \}/);
  assert.match(HOST, /if \(name === 'export'\) return exportConversation\(typeof text === 'string' \? text : ''\);/);
});
