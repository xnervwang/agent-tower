// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation of lib/claude-older-pages.js with its compaction inside a turn, after the question and the reply's
 * call to a tool: the page it opens to starts with half a turn, drawn as the rest of that reply alone under the
 * compaction's line, and the older page brings in the question and the call above the line.
 */
const older = require('./claude-older-pages');

/* t: as lib/claude-older-pages.js run() takes it */
async function run(t) {
  return older.run(t, { half: true });
}

module.exports = { run };
