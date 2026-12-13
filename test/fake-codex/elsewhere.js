// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the stand-in app-server answers for the checks of src/engines/codex/elsewhere.js (test/parts/96h).
 *   FAKE_CODEX_PATHS        JSON { thread id: rollout path }: thread/read gives these threads that path, as Codex
 *                           gives each conversation's rollout file
 *   FAKE_CODEX_DELETE_HELD  a thread whose thread/delete fails as Codex's does while another process holds it
 */
const paths = JSON.parse(process.env.FAKE_CODEX_PATHS || '{}');
const deleteHeld = process.env.FAKE_CODEX_DELETE_HELD || '';

function handle(method, params, fake) {
  if (method === 'thread/read' && paths[params.threadId]) {
    fake.reply({ thread: { ...fake.thread(params.threadId, '/w'), path: paths[params.threadId] } });
    return true;
  }
  if (method === 'thread/delete' && params.threadId === deleteHeld) {
    fake.fail(`thread ${deleteHeld} already has an active writer`);
    return true;
  }
  return false;
}

module.exports = { handle };
