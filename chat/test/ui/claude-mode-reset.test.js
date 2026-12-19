// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code page the sidebar's + keeps as its new conversation (chat/index.js keepsOwn) going back to
 * the mode a new conversation starts in, as the Claude Code panel's + starts its new session in it: the starting mode
 * of the window's settings (src/engines/claude/launch.js startingMode()), the chat panel's resetMode() and the
 * window's call of it.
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

test('a new conversation starts in the mode the setting names, else the one picked last; manual is the default mode, and Bypass permissions is too unless it is allowed', () => {
  assert.deepEqual([
    startingMode({ initialPermissionMode: 'manual' }),
    startingMode({ initialPermissionMode: 'acceptEdits' }),
    startingMode({ initialPermissionMode: 'plan' }),
    startingMode({ initialPermissionMode: 'bypassPermissions' }),
    startingMode({ initialPermissionMode: 'bypassPermissions', allowDangerouslySkipPermissions: true }),
    startingMode({ initialPermissionMode: '' }),
    startingMode({ initialPermissionMode: 'somethingNew' }),
    startingMode(null),
  ], ['default', 'acceptEdits', 'plan', 'default', 'bypassPermissions', '', '', '']);
});

test('a Claude Code page in another mode goes back to the starting one, not kept as the mode chosen last, and the page is told', async () => {
  const c = conversation('claude', 'acceptEdits');
  const { panel, chat } = panelOf(c);
  panel.fromPage({ type: 'ready' });
  await settle();
  chat.resetMode('default');
  await settle();
  assert.deepEqual(c.calls, [['mode', 'default', { keep: false }]]);
  const posted = panel.posted.filter((m) => m.type === 'options').pop();
  assert.equal(posted.options.find((o) => o.id === 'mode').value, 'default', 'the page gets the mode it is in now');
  chat.resetMode('default');
  await settle();
  assert.equal(c.calls.length, 1, 'one in the starting mode already is left alone');
  chat.dispose();
});

test('no starting mode, one the conversation does not offer, or another agent leaves the mode as it is', async () => {
  for (const [c, mode] of [[conversation('claude', 'acceptEdits'), ''], [conversation('claude', 'acceptEdits'), 'dontAsk'], [conversation('codex', 'acceptEdits'), 'default']]) {
    const { chat } = panelOf(c);
    chat.resetMode(mode);
    await settle();
    assert.deepEqual(c.calls, [], `${c.engine} to ${JSON.stringify(mode)}`);
    chat.dispose();
  }
});

test('the window has a Claude Code page the + keeps go back to the starting mode of its settings, beside emptying its box', () => {
  assert.match(INDEX, /if \(keepsOwn && where === 'sidebar' && !temp\) \{[\s\S]*?if \(engine === 'claude'\) \{\s*chat\.clearBox\(\);\s*chat\.resetMode\(claudeLaunch\.startingMode\(claudeSettings\(vscode, context\.globalState\)\)\);\s*\} else chat\.focusInput\(\);/);
});
