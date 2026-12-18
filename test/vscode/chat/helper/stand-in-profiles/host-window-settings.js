// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/host-window-settings.js:
   it answers as the defaults do, and HOST_WINDOW_SETTINGS_LOG, when set, names a file it appends a JSON line to for
   initialize ({ pid, promptSuggestions }), so that a check can tell which program was started with which value. */
const fs = require('fs');

function control(request) {
  if (request.subtype === 'initialize' && process.env.HOST_WINDOW_SETTINGS_LOG) {
    try { fs.appendFileSync(process.env.HOST_WINDOW_SETTINGS_LOG, `${JSON.stringify({ pid: process.pid, promptSuggestions: request.promptSuggestions })}\n`); } catch (_) { /* no log */ }
  }
  return undefined;
}

module.exports = { control };
