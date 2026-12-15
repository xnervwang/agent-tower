// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Insert @-Mention in a notebook cell's editor and in a file's version Source Control opens, as Claude Code's command
 * does: the notebook's reference, after the cell and the lines selected in it; the file's own reference.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mentions = require('../../src/host/mentions');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test('the words before a notebook\'s reference', () => {
  assert.equal(mentions.cellWords(1, { startLine: 1, endLine: 3 }, 10), 'cell 2, lines 1 to 3 of');
  assert.equal(mentions.cellWords(0, { startLine: 4, endLine: 4 }, 10), 'cell 1, line 4 of');
  assert.equal(mentions.cellWords(2, { startLine: 1, endLine: 5 }, 5), 'cell 3 of', 'the whole cell');
  assert.equal(mentions.cellWords(2, null, 5), '', 'no selection: the notebook alone');
});

test('the command takes a cell\'s editor and a git view, and a file\'s as before', () => {
  assert.match(INDEX, /if \(uri && uri\.scheme === 'vscode-notebook-cell'\) \{/);
  assert.match(INDEX, /return toFrontChat\(\(c\) => c\.compose\(words \? \{ refs: \[ref\], draft: `\$\{words\} \$\{ref\.token\}` \} : \{ refs: \[ref\] \}\)\);/);
  assert.match(INDEX, /if \(uri && uri\.scheme === 'git' && uri\.fsPath\) \{/);
  assert.match(INDEX, /if \(!uri \|\| uri\.scheme !== 'file'\) \{ tell\('Open a file in the editor first\.'\); return false; \}/);
});
