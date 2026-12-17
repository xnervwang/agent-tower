// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An untitled document in front of the editor is the open file on a Claude Code page, which names it as the Claude Code
 * panel does (Untitled-1). OpenCode takes a file by its path on disk, so its page neither offers one nor sends it; a
 * notebook or an image, which has a path, it offers as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function conversation(engine) {
  const c = { id: `ses_${engine}`, engine, sent: [], options: () => [], on() { return () => {}; }, send(...a) { c.sent.push(a); }, abort() {},
    setModel: async () => {}, setOption: async () => {}, attachments: () => ({ images: true, files: true, selection: true }), dispose() {} };
  return c;
}
const tracker = (ctx) => ({ describe: () => null, current: () => null, context: () => ctx, onDidChange: () => ({ dispose() {} }) });
function page(engine, file) {
  const conv = conversation(engine);
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {},
    selection: tracker({ selection: null, file }) });
  return { conv, panel, chat };
}
const UNTITLED = { path: 'Untitled-1', name: 'Untitled-1', label: 'Untitled-1', key: 'untitled:Untitled-1' };
const NOTEBOOK = { path: '/w/k28-note.ipynb', name: 'k28-note.ipynb', label: 'k28-note.ipynb', key: '/w/k28-note.ipynb' };

test('an untitled document goes with a message on a Claude Code page, by its name', async () => {
  const { conv, panel, chat } = page('claude', UNTITLED);
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(panel.posted.filter((m) => m.type === 'selection').pop().context.file, UNTITLED);
  panel.fromPage({ type: 'send', text: 'look', context: { kind: 'file', key: UNTITLED.key } });
  await settle();
  assert.deepEqual(conv.sent[0], ['look', { files: [{ path: 'Untitled-1', name: 'Untitled-1', opened: true }] }]);
  chat.dispose();
});

test('an OpenCode page offers no untitled document, and sends none; a notebook it offers', async () => {
  const a = page('opencode', UNTITLED);
  a.panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(a.panel.posted.filter((m) => m.type === 'selection').pop().context.file, null);
  a.panel.fromPage({ type: 'send', text: 'look', context: { kind: 'file', key: UNTITLED.key } });
  await settle();
  assert.deepEqual(a.conv.sent[0], ['look']);
  a.chat.dispose();
  const b = page('opencode', NOTEBOOK);
  b.panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(b.panel.posted.filter((m) => m.type === 'selection').pop().context.file, NOTEBOOK);
  b.chat.dispose();
});
