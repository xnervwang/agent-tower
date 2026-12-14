// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mark that the user stopped the conversation host of this machine (Stop Background Conversations), run/<host>/
 * stopped.json (dirs.js). While it is there no window starts a host by itself, a window opened or reloaded since
 * included; what the user does next in any window that needs a host removes it and starts one (remote.js
 * connectHost). Only the command writes it (chat/src/host/background.js), so that a stop a window asks for in order to
 * hand an older host over leaves none.
 */
const fs = require('fs');
const { privateDir, writeAtomic } = require('./files');

/* Writes the mark for the folders `d` (dirs.js dirs()). */
function mark(d, at = Date.now()) {
  privateDir(d.run);
  writeAtomic(d.stopped, `${JSON.stringify({ at })}\n`);
  return true;
}

/* Removes the mark; false when there was none. */
function clear(d) {
  try { fs.unlinkSync(d.stopped); return true; } catch (_) { return false; }
}

/* Whether the mark is there. */
function marked(d) {
  try { return fs.statSync(d.stopped).isFile(); } catch (_) { return false; }
}

module.exports = { mark, clear, marked };
