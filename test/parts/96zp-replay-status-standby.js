// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /status of a new Codex conversation before and after its first message, against the stand-in app-server with
 * test/fake-codex/modes.js. The page that waits for its first message has a conversation with no thread
 * (createSession opts.standby), whose id Codex does not know; the window starts the thread with that message. As on
 * Codex's page, /status names no conversation before the first message and names the thread after it, and the whole
 * way Codex is asked to start one thread.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'modes.js');
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const { createCodexComposer } = require(path.join(root, 'chat', 'src', 'host', 'codex-composer.js'));
  const log = path.join(tmp('codex-replay-status-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-replay-status-state'), 'state.json');
  fs.writeFileSync(log, '');
  fs.writeFileSync(state, '{}');
  const sent = (method) => readJsonLines(log).filter((r) => r.method === method);
  const engine = createEngine({ home: tmp('codex-replay-status-home'), storageDir: tmp('codex-replay-status-store'),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state } }],
    env: process.env });
  const vscode = { Uri: { file: (p) => ({ fsPath: p }) }, window: { showWarningMessage: async () => undefined, showSaveDialog: async () => undefined } };
  /* What the page's /status gets for `conv`: the status the host posts. */
  const statusOf = async (conv) => {
    const posts = [];
    const part = createCodexComposer({ conversation: conv, engine: () => engine, post: (m) => posts.push(m), vscode });
    try {
      await part.run('status');
      const m = posts.find((p) => p && p.type === 'codexStatus');
      return m && m.status ? m.status : { error: m ? m.error : 'no codexStatus' };
    } finally { part.dispose(); }
  };
  try {
    const waiting = await engine.createSession('/w', { model: 'codex/gpt-test', standby: true });
    const before = await statusOf(waiting);
    eq([before.sessionId, before.threadIds, sent('thread/start').length], ['', [], 0],
      'before the first message /status names no conversation, as Codex\'s page has none yet, and no thread has been started');
    waiting.dispose();

    /* The first message: the window starts the conversation of its own for it (chat-panel.js sendAnew). */
    const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
    const after = await statusOf(conv);
    eq([after.sessionId === conv.id, conv.id !== waiting.id, sent('thread/start').length], [true, true, 1],
      'after it /status names the thread that message started, the one thread Codex was asked to start');
    conv.dispose();
  } catch (e) {
    bad(`/status of a new Codex conversation threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
