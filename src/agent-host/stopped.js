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
 *
 * The windows that heard the host stop keep their last session lists in it (keep()): a window opened or reloaded
 * while it is there lists the conversations from them (answers()), as the windows that saw the stop go on doing,
 * with no host to ask. They go with the mark.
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

function read(d) {
  try { const v = JSON.parse(fs.readFileSync(d.stopped, 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (_) { return null; }
}

/* Adds `answers` ({ request key: answer }) to the mark; false when there is no mark, which this does not write. */
function keep(d, answers) {
  const cur = read(d);
  if (!cur || !answers || typeof answers !== 'object') return false;
  const had = cur.answers && typeof cur.answers === 'object' ? cur.answers : {};
  writeAtomic(d.stopped, `${JSON.stringify({ ...cur, answers: { ...had, ...answers } })}\n`);
  return true;
}

/* The answers kept with the mark, {} when there are none. */
function answers(d) {
  const cur = read(d);
  return cur && cur.answers && typeof cur.answers === 'object' && !Array.isArray(cur.answers) ? cur.answers : {};
}

module.exports = { mark, clear, marked, keep, answers };
