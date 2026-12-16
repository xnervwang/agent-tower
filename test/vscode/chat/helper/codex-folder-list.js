// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For the stand-in app-server (test/fake-codex-app-server.js, FAKE_CODEX_EXTRA) of the chat window test's
 * lib/agent-logos.js: thread/list gives the threads started this run, those in the folders it is asked for when it
 * names some, as Codex lists its conversations, each active now; thread/name/set keeps the name it is given, which that
 * list then reports.
 */
function handle(method, params, fake) {
  const p = params || {};
  if (method === 'thread/name/set' && fake.threads.has(p.threadId)) {
    fake.threads.get(p.threadId).name = String(p.name || '') || null;
    fake.reply({});
    return true;
  }
  if (method !== 'thread/list' || p.ancestorThreadId) return false;
  const cwds = p.cwd ? [].concat(p.cwd).map(String) : null;
  const now = Math.floor(Date.now() / 1000);
  fake.reply({ data: [...fake.threads.values()].filter((t) => !cwds || cwds.includes(String(t.cwd))).map((t) => ({ ...t, updatedAt: now })), nextCursor: null });
  return true;
}

module.exports = { handle };
