// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a Codex conversation again, with no message sent, leaves the time of its last message as its last activity:
 * the conversation says when that was, so that the session list's row and its Last active line do not take the moment
 * it was opened (chat/src/host/session-manager.js falls back to now() for a conversation that says nothing).
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const log = path.join(tmp('codex-reopen-time'), 'requests.jsonl');
  const id = '01a2bbbb-0000-7000-8000-0000000000b1';
  /* The fake's thread was last updated at 1797000100 s (test/fake-codex-app-server.js thread()). */
  const last = 1797000100 * 1000;
  const later = last + 3600e3;
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log } }], env: process.env });
  try {
    const conv = await engine.session(id, { cwd: '/w' });
    eq(Number(conv.lastActiveAt) || 0, last, 'a Codex conversation opened again says its last activity is that of its record');
    const manager = createSessionManager({ makeConversation: () => conv, now: () => later });
    const opened = await manager.open(id);
    eq([opened.ok, opened.ok && opened.entry.lastActiveAt], [true, last],
      'the session list takes the time of its last message, not the moment it was opened');
    /* The row the list draws, whose time and hover's Last active read lastActiveAt: Codex's row of it with the
       conversation open here. */
    const row = opened.ok ? toSession({ id, title: 'Fix the parser', cwd: '/w', createdAt: 1797000000 * 1000, lastActiveAt: last }, manager.snapshot(id), { untitled: '' }) : null;
    eq(row && row.lastActiveAt, last, "its row keeps that time while it is open, as its time and its hover's Last active show it");
    manager.close(id);
  } finally { await engine.dispose(); }
};
