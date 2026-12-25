// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code page that the sidebar's + reuses for its new conversation (chat/index.js keepsOwn): the page
 * returns to the starting mode, as a new session from the Claude Code panel's + does. They cover the starting mode read
 * from the window's settings (src/engines/claude/launch.js startingMode()), the chat panel's resetMode(), and where the
 * window calls it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { startingMode } = require('../../../src/engines/claude/launch');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

/* A conversation of `engine` whose permission mode is `mode`, recording its setOption() calls. */
function conversation(engine, mode) {
  const c = {
    id: '9d0a5b1e-0000-4000-8000-00000000c3d4', engine, cwd: '/w', calls: [], mode,
    on: () => () => {}, send: async () => {}, abort() {}, setModel: async () => {},
    options: () => [{ id: 'mode', name: 'Permission mode', value: c.mode, values: ['default', 'acceptEdits', 'plan', 'bypassPermissions'].map((value) => ({ value, name: value })) }],
    setOption: async (id, value, o) => { c.calls.push([id, value, o]); if (id === 'mode') c.mode = value; },
  };
  return c;
}
function panelOf(conv) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  return { panel, chat };
}

test('startingMode() returns the mode the setting names, maps manual to default, gives Bypass permissions whatever the old setting that allowed it says, and returns none for an unusable setting', () => {
  assert.deepEqual([
    startingMode({ initialPermissionMode: 'manual' }),
    startingMode({ initialPermissionMode: 'acceptEdits' }),
    startingMode({ initialPermissionMode: 'plan' }),
    startingMode({ initialPermissionMode: 'bypassPermissions' }),
    startingMode({ initialPermissionMode: 'bypassPermissions', allowDangerouslySkipPermissions: true }),
    startingMode({ initialPermissionMode: '' }),
    startingMode({ initialPermissionMode: 'somethingNew' }),
    startingMode(null),
  ], ['default', 'acceptEdits', 'plan', 'bypassPermissions', 'bypassPermissions', '', '', '']);
});

test('a Claude Code page in another mode switches back to the starting mode, which is not saved as the last choice', async () => {
  const c = conversation('claude', 'acceptEdits');
  const { panel, chat } = panelOf(c);
  panel.fromPage({ type: 'ready' });
  await settle();
  chat.resetMode('default');
  await settle();
  assert.deepEqual(c.calls, [['mode', 'default', { keep: false }]]);
  const posted = panel.posted.filter((m) => m.type === 'options').pop();
  assert.equal(posted.options.find((o) => o.id === 'mode').value, 'default', 'the page is sent the new mode');
  chat.resetMode('default');
  await settle();
  assert.equal(c.calls.length, 1, 'a page already in the starting mode is left alone');
  chat.dispose();
});

test('a starting mode of Bypass permissions goes with the confirmation the setting that names it gives, not kept as the last choice', async () => {
  const c = conversation('claude', 'acceptEdits');
  const { panel, chat } = panelOf(c);
  panel.fromPage({ type: 'ready' });
  await settle();
  chat.resetMode('bypassPermissions');
  await settle();
  assert.deepEqual(c.calls, [['mode', 'bypassPermissions', { keep: false, confirmed: true }]]);
  chat.dispose();
});

test('the mode is left as it is when there is no starting mode, when the conversation does not offer it, or when the agent is not Claude Code', async () => {
  for (const [c, mode] of [[conversation('claude', 'acceptEdits'), ''], [conversation('claude', 'acceptEdits'), 'dontAsk'], [conversation('codex', 'acceptEdits'), 'default']]) {
    const { chat } = panelOf(c);
    chat.resetMode(mode);
    await settle();
    assert.deepEqual(c.calls, [], `${c.engine} to ${JSON.stringify(mode)}`);
    chat.dispose();
  }
});

test('when the sidebar\'s + reuses a Claude Code page, the window empties its box and resets it to the starting mode from its settings', () => {
  assert.match(INDEX, /if \(keepsOwn && where === 'sidebar' && !temp\) \{[\s\S]*?if \(engine === 'claude'\) \{\s*chat\.clearBox\(\);\s*chat\.resetMode\(claudeLaunch\.startingMode\(claudeSettings\(vscode, context\.globalState\)\)\);\s*\} else chat\.focusInput\(\);/);
});
