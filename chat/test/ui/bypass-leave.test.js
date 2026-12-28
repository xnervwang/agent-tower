// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a Claude Code conversation in Bypass permissions is not taken out of it when the window's settings
 * change: no setting allows or forbids the mode any more, so the window keeps no listener that would do it, and the
 * chat panel has no call for it. The mode is left only as the user picks another one in the conversation.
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

test('a Claude Code conversation in Bypass permissions is left in it by its chat panel', async () => {
  const c = conversation('claude', 'bypassPermissions');
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond: () => {} });
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(typeof chat.leaveBypass, 'undefined', 'the panel has no call that takes it out');
  assert.deepEqual(c.calls, [], 'nothing was set');
  const posted = panel.posted.filter((m) => m.type === 'options').pop();
  assert.equal(posted.options.find((o) => o.id === 'mode').value, 'bypassPermissions', 'the page is told the mode it is in');
  chat.dispose();
});

test('the window keeps no listener that takes conversations out of Bypass permissions when its settings change', () => {
  assert.doesNotMatch(INDEX, /leaveBypass/);
  assert.doesNotMatch(INDEX, /allowDangerouslySkipPermissions/);
});
