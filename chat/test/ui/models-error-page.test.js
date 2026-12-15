// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation's page is told why its engine could not list its models when another engine listed theirs: the list
 * of every agent's models comes together, one that fails giving none, and the engine's own words (modelsError) are the
 * page's `error`. A Codex page takes Retry loading models from that error, not from a list with no model.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function open(models, modelsError) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'codex';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => models, modelsError, model: null });
  panel.fromPage({ type: 'ready' });
  return { panel, chat };
}
const lastModels = (panel) => panel.posted.filter((m) => m.type === 'models').pop();

test("the page gets the failing engine's words when another engine listed its models", async () => {
  const { panel, chat } = open([], async () => 'app-server is not running');
  await settle();
  const m = lastModels(panel);
  assert.deepEqual([m.models, m.error], [[], 'app-server is not running']);
  chat.dispose();
});

test('a list of no model is no failure', async () => {
  const { panel, chat } = open([], async () => '');
  await settle();
  assert.deepEqual([lastModels(panel).models, lastModels(panel).error], [[], '']);
  chat.dispose();
  const thrown = open([], async () => { throw new Error('host gone'); });
  await settle();
  assert.equal(lastModels(thrown.panel).error, '', 'an engine that cannot say gives no error');
  thrown.chat.dispose();
});

test('the host asks the engines why, and a Codex page judges by that', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /modelsError: \(\) => backend\.modelErrors\(\)\.then\(\(e\) => String\(e\[conv\.engine \|\| 'opencode'\] \|\| ''\)\),/);
  const chrome = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
  assert.match(chrome, /if \(m\.error\) modelsState = retries\.failed\(\); else \{ retries\.listed\(\); modelsState = 'ready'; \}/);
  const backend = fs.readFileSync(path.join(ROOT, 'src', 'host', 'backend.js'), 'utf8');
  assert.match(backend, /modelErrors: \(\) => \(made && typeof made\.modelErrors !== 'function' \? Promise\.resolve\(\{\}\) : call\('modelErrors'\)\)/);
});
