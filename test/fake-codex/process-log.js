// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which process of test/fake-codex-app-server.js was asked what. The window's work plan pass
 * (chat/src/host/codex-work-plan.js localOpener) starts an app-server of its own for the first channel and stops it
 * once done, and a check uses this file to tell that process from the one a conversation runs on. With
 * FAKE_CODEX_PROCESS_LOG set, handle() (FAKE_CODEX_EXTRA) appends one JSON line { pid, method, text } to that file for
 * each request, `text` being the words of a turn/start's message. It answers none of the requests.
 */
const fs = require('fs');

function handle(method, params) {
  const file = process.env.FAKE_CODEX_PROCESS_LOG || '';
  if (!file) return false;
  const text = method === 'turn/start' ? (((params && params.input) || []).find((c) => c && c.type === 'text') || {}).text || '' : '';
  try { fs.appendFileSync(file, `${JSON.stringify({ pid: process.pid, method, text })}\n`); } catch (_) { /* a lost line only makes the check's log shorter */ }
  return false;
}

module.exports = { handle };
