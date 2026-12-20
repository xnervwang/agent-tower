// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar's history command goes by the name Claude Code's sidebar gives it, Session History, with Hide Session
 * History while the list is open; the comments, the window tests' feature list and the tests that name the command call
 * it so too, and none of them the name it had before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
/* The name before, put together so that this file does not hold it. */
const BEFORE = ['Show', 'Conversation', 'History'].join(' ');

test('the history commands are Session History and Hide Session History', () => {
  const title = (id) => (PKG.contributes.commands.find((c) => c.command === id) || {}).title;
  assert.equal(title('agentTower.chat.showHistory'), 'Session History');
  assert.equal(title('agentTower.chat.hideHistory'), 'Hide Session History');
});

test('the places that name the command call it Session History', () => {
  const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
  for (const rel of ['chat/media/history-list.js', 'chat/src/host/history-list.js', 'chat/src/host/chat-sidebar.js',
    'chat/test/host/extension-history.test.js']) {
    assert.equal(read(rel).includes(BEFORE), false, `${rel} has the name it had before`);
  }
  const features = require(path.join(REPO, 'test', 'vscode', 'chat', 'lib', 'features.js')).load();
  assert.equal(JSON.stringify(features).includes(BEFORE), false, 'test/vscode/chat/features/ has the name it had before');
  assert.match(read('chat/src/host/chat-sidebar.js'), /Hide Session History\n\s*in place of Session History/);
  const feature = features.find((f) => f.id === 'history-list');
  assert.match(feature.what, /^Session History: /);
});

test('no file of the extension or its docs keeps the name it had before', () => {
  const found = [];
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.name === 'node_modules' || d.name.startsWith('.') || d.name.startsWith('r7g-out') || d.name === 'build') continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (/\.(js|json|md|css|html)$/.test(d.name) && fs.readFileSync(p, 'utf8').includes(BEFORE)) found.push(path.relative(REPO, p));
    }
  };
  for (const top of ['chat', 'src', 'docs', 'shared', 'test']) if (fs.existsSync(path.join(REPO, top))) walk(path.join(REPO, top));
  assert.deepEqual(found, []);
});
