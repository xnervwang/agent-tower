// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For test/fake-codex-app-server.js (FAKE_CODEX_EXTRA): thread/read gives each thread the rollout file
 * FAKE_CODEX_PLAN_ROLLOUT names as its path, as Codex names the file it keeps a conversation in, so that the engine's
 * information about the conversation reads the work plan's notes in it. Without that setting it answers nothing.
 */
function handle(method, params, fake) {
  const file = process.env.FAKE_CODEX_PLAN_ROLLOUT || '';
  if (method !== 'thread/read' || !file) return false;
  const id = params && params.threadId;
  fake.reply({ thread: { ...(fake.threads.get(id) || fake.thread(id, '/w')), path: file } });
  return true;
}

module.exports = { handle };
