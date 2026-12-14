// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code conversation leaving Bypass permissions once the setting that allows it is turned off, as
 * Claude Code's panel takes its sessions out of it: the chat panel's leaveBypass() and the window's call of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

/* A conversation of `engine` whose permission mode is `mode`, recording its setOption() calls. */
function conversation(engine, mode) {
  const c = {
    id: '9d0a5b1e-0000-4000-8000-00000000b1b2', engine, cwd: '/w', calls: [], mode,
    on: () => () => {}, send: async () => {}, abort() {}, setModel: async () => {},
    options: () => [{ id: 'mode', name: 'Permission mode', value: c.mode, values: ['default', 'acceptEdits', 'bypassPermissions'].map((value) => ({ value, name: value })) }],
    setOption: async (id, value, o) => { c.calls.push([id, value, o]); if (id === 'mode') c.mode = value; },
  };
  return c;
}
function panelOf(conv) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  return { panel, chat };
}

test('a Claude Code conversation in Bypass permissions goes back to the default mode, not kept as the mode chosen last', async () => {
  const c = conversation('claude', 'bypassPermissions');
  const { panel, chat } = panelOf(c);
  panel.fromPage({ type: 'ready' });
  await settle();
  chat.leaveBypass();
  await settle();
  assert.deepEqual(c.calls, [['mode', 'default', { keep: false }]]);
  const posted = panel.posted.filter((m) => m.type === 'options').pop();
  assert.equal(posted.options.find((o) => o.id === 'mode').value, 'default', 'the page gets the mode it is in now');
  chat.leaveBypass();
  await settle();
  assert.equal(c.calls.length, 1, 'one in the default mode already is left alone');
  chat.dispose();
});

test('a conversation in another mode, or of another agent, is left alone', async () => {
  for (const c of [conversation('claude', 'acceptEdits'), conversation('codex', 'bypassPermissions')]) {
    const { chat } = panelOf(c);
    chat.leaveBypass();
    await settle();
    assert.deepEqual(c.calls, [], `${c.engine} in ${c.mode}`);
    chat.dispose();
  }
});

test('the window asks its chat panels to leave Bypass permissions once its setting no longer allows it, and keeps no choice for that', () => {
  assert.match(INDEX, /subs\.push\(onDidChangeClaudeSettings\(vscode, \(\) => \{[\s\S]*?allowDangerouslySkipPermissions === true[\s\S]*?if \(!allowed\) for \(const c of chats\) if \(!c\.disposed && typeof c\.leaveBypass === 'function'\) c\.leaveBypass\(\);/);
  assert.match(INDEX, /conv\.setOption = \(optionId, value, o\) => Promise\.resolve\(set\(optionId, value\)\)\.then\(\(r\) => \{\s*if \(o && o\.keep === false\) return r;/);
});
