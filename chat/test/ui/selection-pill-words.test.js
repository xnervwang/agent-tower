// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the words of the pill under the message box for the editor's selection or open file, as the Claude Code
 * panel's new look has them: its tooltip says what the agent is shown, and its × is Remove from message.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test('the pill\'s tooltip says which lines of which file the agent is shown, or that the file is open', () => {
  const sel = { kind: 'selection', name: 'rules.py', label: 'rules.py:3-5', path: '/w/expenses/rules.py', startLine: 3, endLine: 5 };
  assert.equal(C.contextTip(sel, 'Claude'), 'Showing Claude lines 3–5 of rules.py');
  assert.equal(C.contextTip({ ...sel, label: 'rules.py:3', endLine: 3 }, 'Claude'), 'Showing Claude line 3 of rules.py', 'one line');
  assert.equal(C.contextTip(sel, 'OpenCode'), 'Showing OpenCode lines 3–5 of rules.py', 'the agent named as in the placeholder');
  assert.equal(C.contextTip({ kind: 'file', name: 'rules.py', label: 'rules.py', path: '/w/expenses/rules.py' }, 'Claude'), 'Showing Claude that rules.py is open');
});

test('the page puts that tooltip on the pill while it goes with the message, naming the agent as its placeholder does', () => {
  assert.match(PAGE, /const tip = C\.contextTip\(item, AGENT === 'Claude Code' \? 'Claude' : AGENT\);/);
  assert.match(PAGE, /else if \(item\.kind === 'selection'\) selBtn\.title = goes \? `\$\{tip\}\. Click to keep it even after you select something else\.` : `Add \$\{item\.label\} to the message`;/);
  assert.match(PAGE, /else selBtn\.title = goes \? `\$\{tip\}\. Click to leave it out\.` : `Send \$\{item\.label\} with the message`;/);
  assert.doesNotMatch(PAGE, /goes with your message \(/);
});

test('the pill\'s × reads Remove from message, as its tooltip and to a screen reader', () => {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond() {} });
  try {
    const drop = /<button id="ctxDrop"[^>]*>/.exec(panel.webview.html);
    assert.ok(drop, 'the page has the ×');
    assert.match(drop[0], / title="Remove from message"/);
    assert.match(drop[0], / aria-label="Remove from message"/);
  } finally { chat.dispose(); }
});
