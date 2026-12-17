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
  assert.match(HOST, /\{ name: 'copy', description: 'Copy the last response to clipboard \(\/copy 2 for the one before\)', icon: 'copy', args: true, over: true \}/);
  assert.match(HOST, /if \(name === 'export'\) return exportConversation\(typeof text === 'string' \? text : ''\);/);
});

test('/copy [N] copies as Claude Code\'s does: a Claude Code conversation by each reply text, and says what it copied', () => {
  const { copyPick } = require('../../src/host/transcript');
  const items = [
    { kind: 'text', turn: 't1', id: 1, text: 'First answer.' },
    { kind: 'text', turn: 't2', id: 2, text: 'Second,' },
    { kind: 'text', turn: 't2', id: 3, text: 'in two\nparts.' },
  ];
  assert.deepEqual(copyPick(items, '', { perMessage: true }), { text: 'in two\nparts.', notice: 'Copied to clipboard (13 characters, 2 lines)' });
  assert.equal(copyPick(items, '2', { perMessage: true }).text, 'Second,', 'the text before it in the same turn');
  assert.equal(copyPick(items, '2').text, 'First answer.', 'by turn for the other agents');
  assert.deepEqual(copyPick(items, 'abc', { perMessage: true }), { notice: 'Usage: /copy [N] where N is 1 (latest), 2, 3, … Got: abc' });
  assert.deepEqual(copyPick(items, '9', { perMessage: true }), { notice: 'Only 3 assistant messages available to copy' });
  assert.deepEqual(copyPick([], ''), { notice: 'No assistant message to copy' });
  const many = Array.from({ length: 25 }, (_, i) => ({ kind: 'text', turn: `t${i}`, id: i, text: `r${i}` }));
  assert.deepEqual(copyPick(many, '21', { perMessage: true }), { notice: 'Only 20 assistant messages available to copy' }, 'the latest 20, as Claude Code');
});

test('/export asks before it replaces a file, and without one offers Copy to clipboard or Save to file', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(index, /if \(target && fs\.existsSync\(target\)\) \{\n\s*const ok = await vscode\.window\.showWarningMessage\(`\$\{path\.basename\(target\)\} already exists\. Replace it\?`, \{ modal: true \}, 'Replace'\);/);
  assert.match(index, /showQuickPick\(\[\{ label: 'Copy to clipboard', id: 'copy' \}, \{ label: 'Save to file', id: 'file' \}\], \{ title: 'Export conversation' \}\)/);
});
