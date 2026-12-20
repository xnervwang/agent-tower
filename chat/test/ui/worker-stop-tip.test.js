// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The hover text of Stop on a claude -p worker's card in a Claude Code conversation's agent map, by the system of the
 * extension host that stops it: the panel sends that system with the page's caps (src/ui/chat-panel.js postCaps), and
 * the page words the worker's Stop by it (media/chat.js workerStopTip): on Windows taskkill once the process's creation
 * time matches its session record, elsewhere SIGTERM once its session record gives the same session, as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test("on Windows a worker's Stop says it is ended with taskkill once its creation time matches; on macOS and Linux it says SIGTERM, as before", () => {
  const win = P.workerStopTip('win32');
  assert.equal(win, 'Ends it and what it started with taskkill /T /F, once its creation time shows it is still the process its session record names.');
  assert.doesNotMatch(win, /SIGTERM|SIGKILL/);
  for (const os of ['linux', 'darwin', '', undefined]) {
    assert.equal(P.workerStopTip(os), 'Sends SIGTERM to it and to what it started, once its session record shows it is still the same session.', String(os));
  }
});

test("the page words a worker's Stop by the system its caps name, and draws the map again when that system comes", () => {
  assert.match(PAGE, /e\.kind === 'worker'\s*\n\s*\? P\.workerStopTip\(caps\.hostOs\)/);
  assert.match(PAGE, /caps\.hostOs = typeof m\.hostOs === 'string' \? m\.hostOs\.slice\(0, 20\) : '';\n\s*noteCaps\(\);\n\s*if \(agentMap && osWas !== caps\.hostOs\) drawMap\(\);/);
});

test("the panel's caps name the system this extension host runs on", async () => {
  const conv = { id: '3f2b6c1e-0000-4000-8000-00000000000c', engine: 'claude', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, options: () => [],
    attachments: () => ({ images: true, files: false, selection: false }), dispose() {} };
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    const caps = panel.posted.filter((m) => m.type === 'caps').pop();
    assert.ok(caps, 'caps are sent');
    assert.equal(caps.hostOs, process.platform);
  } finally { chat.dispose(); }
});
