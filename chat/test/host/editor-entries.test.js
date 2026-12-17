// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the editor's menus put in the message box (src/host/editor-entries.js) and where package.json offers
 * them, as Claude Code's panel offers its own: Add to Conversation on folders and on the Source Control view's changed
 * files, Add Cell to Chat on a notebook cell, Fix with Agent Tower on a failed test, and Resolve Merge Conflicts
 * on a conflicted file and the Merge Changes group.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { urisOf, cellDraft, testFixDraft, mergeDraft } = require('../../src/host/editor-entries');

const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));
const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

class U { constructor(p) { this.p = p; } toString() { return `file://${this.p}`; } }
const isUri = (u) => u instanceof U;

test('a menu command\'s files: Uris, lists of them, Source Control resource states and groups, each once', () => {
  const a = new U('/w/a.js');
  const b = new U('/w/b.js');
  assert.deepEqual(urisOf([a, [a, b]], isUri), [a, b], "the Explorer's clicked file and its selection");
  assert.deepEqual(urisOf([{ resourceUri: a }, { resourceUri: b }], isUri), [a, b], "the Source Control view's changed files");
  assert.deepEqual(urisOf([{ resourceStates: [{ resourceUri: b }] }], isUri), [b], 'a resource group');
  assert.deepEqual(urisOf([undefined, 'x', { other: 1 }], isUri), []);
});

test('a notebook cell goes in with its number, its notebook, its source and what it printed; one that failed asks to fix it', () => {
  assert.equal(cellDraft({ index: 1, text: 'print(2)', outputs: ['2\n'], error: false, ref: '@nb.ipynb' }), 'Cell 2 of @nb.ipynb:\n```\nprint(2)\n```\nOutput:\n```\n2\n\n```');
  assert.match(cellDraft({ index: 0, text: '1/0', outputs: ['ZeroDivisionError: division by zero'], error: true, ref: '@nb.ipynb' }), /^Fix the error in cell 1 of @nb\.ipynb:\n/);
  assert.equal(cellDraft({ index: 0, text: 'x = "```"', outputs: [], ref: '' }), 'Cell 1:\n````\nx = "```"\n````', 'a fence longer than any in the cell');
});

test('a failed test asks to fix it in the test\'s lines, with what failed, as Claude Code\'s Fix with Claude Code', () => {
  assert.equal(testFixDraft({ token: '@tests/test_cli.py#L3-5' }, { label: 'test_adds', at: '/w/tests/test_cli.py:4', message: 'assert 3 == 2', expected: '2', actual: '3' }),
    'Fix this test failure in @tests/test_cli.py#L3-5:\n\nTest: test_adds\n\nFailed at: /w/tests/test_cli.py:4\n\nassert 3 == 2\n\nExpected:\n2\n\nActual:\n3');
  assert.equal(testFixDraft(null, {}), 'Fix this test failure');
  assert.equal(mergeDraft([{ token: '@a.js' }, { token: '@src/b.js' }]), 'Resolve the merge conflicts in @a.js @src/b.js');
});

test('package.json offers them where Claude Code\'s panel does', () => {
  const c = PKG.contributes;
  const has = (menu, command) => (c.menus[menu] || []).filter((m) => m.command === command);
  assert.ok(c.commands.some((x) => x.command === 'agentTower.chat.addCellToConversation' && x.title === 'Agent Tower: Add Cell to Chat'));
  assert.ok(c.commands.some((x) => x.command === 'agentTower.chat.fixTestFailure' && x.title === 'Fix with Agent Tower'));
  assert.ok(c.commands.some((x) => x.command === 'agentTower.chat.resolveMergeConflicts' && x.title === 'Resolve Merge Conflicts'));
  assert.equal(has('notebook/cell/title', 'agentTower.chat.addCellToConversation').length, 1);
  assert.equal(has('testing/message/context', 'agentTower.chat.fixTestFailure')[0].when, 'config.agentTower.chat.showFixActions && isWorkspaceTrusted');
  assert.match(has('testing/message/content', 'agentTower.chat.fixTestFailure')[0].when, /!testMessage && !testResultOutdated/);
  assert.match(has('editor/title', 'agentTower.chat.resolveMergeConflicts')[0].when, /!isInDiffEditor && !isMergeEditor && resource in git\.mergeChanges/);
  assert.deepEqual(has('scm/resourceGroup/context', 'agentTower.chat.resolveMergeConflicts').map((m) => m.group), ['inline@0', 'z_chat@2']);
  assert.ok((c.menus.commandPalette || []).some((m) => m.command === 'agentTower.chat.fixTestFailure' && m.when === 'false'), 'it needs a test failure to work on');
  assert.match(HOST, /warn\(`Finish or close the open merge editor first\. Choose Don't Save to keep the conflict markers that \$\{!engine \|\| engine === 'claude' \? 'Claude' : 'the agent'\} needs\.`\)/, 'an open merge editor is finished or closed first, in a warning as Claude Code asks, naming Claude on a Claude Code conversation');
});
