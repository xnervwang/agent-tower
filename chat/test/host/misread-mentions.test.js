// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A path Claude Code would read as another mention is not put into a Claude Code message box, and the page says so,
 * as Claude Code's panel does: from a drop, Add to Conversation, Attach file and Resolve Merge Conflicts alike.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mentions = require('../../src/host/mentions');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test("the paths Claude Code's panel will not mention", () => {
  for (const p of ['a#b.txt', 'say "hi".md', 'x @y.txt', 'logs/@terminal:1', 'x/@browser', ' lead.txt', 'trail.txt ', '~', '~/notes.md', 'helper (agent)', '']) {
    assert.equal(mentions.misreadByClaude(p), true, JSON.stringify(p));
  }
  for (const p of ['src/a.js', 'my notes/a b.txt', 'docs/@scope/x.md', '/w/proj/a~b.js', 'browser.js']) {
    assert.equal(mentions.misreadByClaude(p), false, JSON.stringify(p));
  }
  assert.equal(mentions.misreadNote(['a#b.txt']), "This path can't be @-mentioned, because Claude Code would read it as a different mention: a#b.txt");
  assert.match(mentions.misreadNote(['a#b', 'c"d']), /^2 paths were not added to the message box\. Some paths can’t be @-mentioned/);
  assert.equal(mentions.misreadNote([]), '');
});

test('a Claude Code page leaves them out and says which; the other pages take them', () => {
  const run = (engine) => {
    const panel = createFakePanel();
    const conversation = { engine, on: () => () => {}, send() {}, abort() {}, setModel: async () => {}, dispose() {}, attachments: () => ({ files: true }) };
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
    try {
      panel.fromPage({ type: 'ready' });
      chat.compose({ refs: [{ token: '@ok.js', path: '/w/ok.js', name: 'ok.js', rel: 'ok.js' }, { token: '@a#b.js', path: '/w/a#b.js', name: 'a#b.js', rel: 'a#b.js' }] });
      chat.compose({ refs: [{ token: '@~/x', path: '/home/u/x', name: 'x', rel: '~/x' }] });
      return panel.posted.filter((m) => m.type === 'compose' || m.type === 'note').map((m) => (m.type === 'note' ? m.text : m.refs.map((r) => r.rel)));
    } finally { chat.dispose(); }
  };
  assert.deepEqual(run('claude'), [
    "This path can't be @-mentioned, because Claude Code would read it as a different mention: a#b.js", ['ok.js'],
    "This path can't be @-mentioned, because Claude Code would read it as a different mention: ~/x",
  ], 'nothing to put in the box: no compose at all');
  assert.deepEqual(run('opencode'), [['ok.js', 'a#b.js'], ['~/x']]);
  assert.match(INDEX, /const kept = c\.conversation && c\.conversation\.engine === 'claude' \? refs\.filter\(\(r\) => !mentions\.misreadByClaude\(r\.rel\)\) : refs;/, 'Resolve Merge Conflicts too');
});
