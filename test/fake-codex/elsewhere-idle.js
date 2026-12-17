// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For the stand-in app-server (test/fake-codex-app-server.js, FAKE_CODEX_EXTRA) of the chat window test's
 * lib/cx-elsewhere-idle.js: thread/list gives one conversation, FAKE_CODEX_IDLE_ID named "Held in a terminal", in the
 * folder FAKE_CODEX_IDLE_CWD and not archived, and thread/read gives it in that folder. With FAKE_CODEX_HELD naming it,
 * resuming it fails as Codex refuses one another process holds.
 */
const ID = process.env.FAKE_CODEX_IDLE_ID || '';
const CWD = process.env.FAKE_CODEX_IDLE_CWD || '';

function handle(method, params, fake) {
  const p = params || {};
  if (!ID || !CWD) return false;
  const one = () => ({ ...fake.thread(ID, CWD), name: 'Held in a terminal' });
  if (method === 'thread/list' && !p.ancestorThreadId) {
    const cwds = p.cwd ? [].concat(p.cwd).map(String) : null;
    fake.reply({ data: !p.archived && (!cwds || cwds.includes(CWD)) ? [one()] : [], nextCursor: null });
    return true;
  }
  if (method === 'thread/read' && p.threadId === ID) {
    fake.reply({ thread: one() });
    return true;
  }
  return false;
}

module.exports = { handle };
