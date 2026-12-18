// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which process of test/fake-codex-app-server.js was asked what, for a check that tells the app-server a conversation
 * runs on from another the window starts for the same channel (the work plan's pass, chat/src/host/codex-work-plan.js
 * localOpener, starts one of its own for the first channel and stops it once done). With FAKE_CODEX_PROCESS_LOG set,
 * handle() (FAKE_CODEX_EXTRA) appends one JSON line { pid, method, text } to that file for each request, `text` the
 * words of a turn/start's message, and answers none of them.
 */
const fs = require('fs');

function handle(method, params) {
  const file = process.env.FAKE_CODEX_PROCESS_LOG || '';
  if (!file) return false;
  const text = method === 'turn/start' ? (((params && params.input) || []).find((c) => c && c.type === 'text') || {}).text || '' : '';
  try { fs.appendFileSync(file, `${JSON.stringify({ pid: process.pid, method, text })}\n`); } catch (_) { /* the check reads what was written */ }
  return false;
}

module.exports = { handle };
