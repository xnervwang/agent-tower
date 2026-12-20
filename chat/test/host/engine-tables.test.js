// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's words and page attributes that name each of the four agents: the banner of a conversation another
 * program has open, and the agent a chat page is drawn for (its body's data-agent). Each table behind them is made from
 * src/engines/registry.js; these are the values each gave when it was written out by hand.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fake = require('./fake-vscode');

fake.install(fake.create().vscode);
const { heldText } = require('../../src/host/chat-editor');
const { createHeldPage } = require('../../src/host/held-page');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const FOUR = ['opencode', 'claude', 'codex', 'antigravity'];
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test("a conversation another program has open is named for its agent's program, and for any program when its agent is not known", () => {
  assert.deepEqual([...FOUR, 'nope', undefined].map((e) => heldText('', e)), ['Open in another OpenCode process.', 'Open in another Claude Code process.',
    'This is open in another app\nClose it there to continue here.', 'Open in another Antigravity process.', 'Open in another program.', 'Open in another program.']);
});

test("a chat page is drawn for its agent; an Antigravity conversation's page is OpenCode's", async () => {
  const got = [];
  for (const engine of [...FOUR, 'nope']) {
    const vscode = createFakeVscode();
    const made = [];
    const engines = Object.fromEntries([...FOUR, 'nope'].map((e) => [e, { readHistory: async () => [] }]));
    const heldPage = createHeldPage({
      backend: { engine: (e) => engines[e] || null, engineOf: () => engine },
      folderOf: () => '/work/proj',
      makePanel: (opts) => { const c = new ChatPanel({ ...opts, vscode, extensionUri: Uri.file(ROOT) }); made.push(c); return c; },
      log: () => {},
    });
    const panel = createFakePanel();
    const view = heldPage(panel, { sessionId: `s-${engine}`, engine, banner: { text: 'held', retry: false }, retry: () => {} });
    await settle();
    got.push([engine, view ? (/<body data-agent="([^"]*)"/.exec(panel.webview.html) || [])[1] : '(no page)']);
    for (const c of made) { try { c.dispose(); } catch (_) { /* gone */ } }
  }
  assert.deepEqual(got, [['opencode', 'OpenCode'], ['claude', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'OpenCode'], ['nope', 'OpenCode']]);
});
