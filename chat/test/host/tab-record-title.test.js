// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record of this window's chat tabs names each by its conversation's title where the window knows one: from VS Code
 * 1.106 a tab keeps the resource it opened with once its page has had a turn, so a new conversation's resource stays
 * "New conversation", and a tab VS Code dropped would open again under that name (src/host/tab-record.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'host', 'agenttower-source.js'), 'utf8');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test("a chat tab is recorded under its conversation's title, else its resource's name", () => {
  assert.match(INDEX, /title: titleOf\(ap\.sessionOfUri\(t\.input\.uri\)\) \|\| ap\.nameOfUri\(t\.input\.uri\), viewColumn: g\.viewColumn, active: t\.isActive/);
  assert.ok(INDEX.indexOf('const titleOf = (id) =>') < INDEX.indexOf('const tabRecord = createTabRecord({'), 'titleOf is there before the record reads the tabs');
  /* A recorded title opens the tab again under the resource that carries it. */
  assert.match(INDEX, /reopen: \(t\) => Promise\.resolve\(vscode\.commands\.executeCommand\('vscode\.openWith', ap\.uriOf\(t\.sessionId, t\.title\)/);
  assert.match(SOURCE, /const uriOf = \(sessionId, title\) => vscode\.Uri\.from\(\{ scheme: SCHEME, path: `\/\$\{sessionId\}\/\$\{tabName\(title, sessionId\) \|\| NO_TITLE\}` \}\);/);
});
