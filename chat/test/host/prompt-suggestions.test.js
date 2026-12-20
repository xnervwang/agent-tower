// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Claude Code's prompt suggestions on a chat page, as the Claude Code panel has them: the panel gives the page
 * the latest suggestion, a message or a turn that starts ends it, the program pauses them while the tab cannot be seen
 * and hears again when agentTower.chat.promptSuggestions changes, which claudeSettings() gives; the page shows it in the
 * empty, idle box, and Tab takes it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');
const { claudeSettings, KEYS } = require('../../src/host/claude-settings');
const P = require('../../media/chat.js');
const chatText = require('../ui/page-text');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const PAGE = chatText.script();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

function setup() {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  const paused = [];
  conversation.pauseSuggestions = (p) => paused.push(p);
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, now: () => 1000 });
  panel.fromPage({ type: 'ready' });
  return { panel, chat, paused };
}
const told = (panel) => panel.posted.filter((m) => m.type === 'suggestion').map((m) => m.text);

test('the page gets the latest suggestion, and a message or a turn that starts ends it', () => {
  const { panel, chat } = setup();
  try {
    chat.dispatch({ type: 'promptSuggestion', suggestion: 'Run the tests', at: 5 });
    chat.dispatch({ type: 'promptSuggestion', suggestion: 'Run the tests', at: 6 });
    chat.dispatch({ type: 'turnStart', turnId: 't1', at: 7 });
    chat.dispatch({ type: 'promptSuggestion', suggestion: 'Commit it', at: 8 });
    chat.dispatch({ type: 'promptSuggestion', suggestion: '', at: 9 });
    assert.deepEqual(told(panel), ['Run the tests', '', 'Commit it', ''], 'once each, and taken back');
    assert.equal(chat.state.items.length, 0, 'it is no item of the conversation');
  } finally { panel.dispose(); }
});

test('the program pauses them while the tab cannot be seen, and is told again when the setting changes', () => {
  const { panel, chat, paused } = setup();
  try {
    assert.deepEqual(paused, [false], 'a tab that can be seen, once the page is ready');
    panel.hide();
    panel.hide();
    panel.show();
    chat.pauseSuggestions(true);
    assert.deepEqual(paused, [false, true, false, false]);
  } finally { panel.dispose(); }
  assert.match(INDEX, /if \(e\.affectsConfiguration\(`\$\{brand\.prefix\}\.promptSuggestions`\)\) for \(const c of chats\) c\.pauseSuggestions\(true\);/);
});

test('agentTower.chat.promptSuggestions, on by default, is what claudeSettings() gives the engine', () => {
  const p = PKG.contributes.configuration.properties['agentTower.chat.promptSuggestions'];
  assert.deepEqual([p.type, p.default], ['boolean', true]);
  assert.equal(KEYS.promptSuggestions, 'agentTower.chat.promptSuggestions');
  const vs = (v) => ({ workspace: { isTrusted: true, getConfiguration: () => ({ get: (k, d) => (k === 'promptSuggestions' && v !== undefined ? v : d) }) } });
  assert.equal(claudeSettings(vs(undefined), null).promptSuggestions, true);
  assert.equal(claudeSettings(vs(false), null).promptSuggestions, false);
});

test('the page shows it in the empty, idle box, Tab takes it, and sending ends it', () => {
  assert.equal(P.takesSuggestion('', 'Run the tests'), true);
  assert.equal(P.takesSuggestion('x', 'Run the tests'), false, 'not over words typed');
  assert.equal(P.takesSuggestion('', ''), false);
  assert.match(PAGE, /if \(C\.suggestionShows\(\{ suggestion, busy, selection: !!editorCtx\.selection, pageFocused: document\.hasFocus\(\) \}\)\) input\.placeholder = suggestion;/);
  assert.match(PAGE, /if \(e\.key === 'Tab' && !e\.shiftKey && !e\.ctrlKey && !e\.metaKey && !e\.altKey && !composing && !\(menu && menu\.items\.length\) && P\.takesSuggestion\(input\.value, suggestion\)\) \{\n\s*e\.preventDefault\(\);\n\s*input\.value = suggestion;/);
  assert.match(PAGE, /setSuggestion\(''\);\n\s*const msg = \{ type: 'send', text \};/);
  assert.match(PAGE, /\} else if \(m\.type === 'suggestion'\) \{\n\s*setSuggestion\(typeof m\.text === 'string' \? m\.text : ''\);/);
});
