// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * agentTower.chat.transcriptWidth: how wide messages and the message box can get, as Claude Code's panel takes
 * claudeCode.transcriptWidth (narrow 768, medium 960, wide 1280 pixels, the default). The panel sends the width with
 * the page's view ('width' { px }), and the page lays its column out in it (chat.css --dock).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PKG = require(path.join(ROOT, '..', 'package.json'));
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test('the setting: narrow, medium or wide, wide by default, one value for the machine, as Claude Code\'s', () => {
  const p = PKG.contributes.configuration.properties['agentTower.chat.transcriptWidth'];
  assert.deepEqual([p.type, p.enum, p.default, p.scope], ['string', ['narrow', 'medium', 'wide'], 'wide', 'application']);
  assert.deepEqual(p.enumDescriptions, ['Up to 768 pixels.', 'Up to 960 pixels.', 'Up to 1280 pixels.']);
  assert.match(INDEX, /width: \(\) => \(\{ narrow: 768, medium: 960 \}\)\[vscode\.workspace\.getConfiguration\(brand\.prefix\)\.get\('transcriptWidth', 'wide'\)\] \|\| 1280,/);
  assert.match(INDEX, /\[\.\.\.PAGE_PARTS, 'spinnerVerbs', 'transcriptWidth'\]\.some\(/, 'a change goes to every page at once');
});

test('the panel sends the page its width, 1280 for anything else, and nothing without one', () => {
  const run = (view) => {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond() {}, view });
    try { panel.fromPage({ type: 'ready' }); return panel.posted.filter((m) => m.type === 'width').map((m) => m.px); } finally { chat.dispose(); }
  };
  const view = (w) => ({ focus: () => false, pin: () => true, width: () => w });
  assert.deepEqual(run(view(768)), [768]);
  assert.deepEqual(run(view(960)), [960]);
  assert.deepEqual(run(view(5000)), [1280]);
  assert.deepEqual(run({ focus: () => false }), []);
});

test('the page lays its column out in the width it is sent, and in no other', () => {
  assert.match(PAGE, /\} else if \(m\.type === 'width'\) \{[\s\S]{0,300}if \(\[768, 960, 1280\]\.includes\(m\.px\)\) document\.body\.style\.setProperty\('--dock', `\$\{m\.px\}px`\);/);
});
