// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code Read's row that opens nothing, as the Claude Code panel's new look draws it, for a read of part of a
   file, of the whole, of an empty file and of a range, and one that failed with and without the panel's sentence:
   its head no button and no tab stop, no arrow pointed at, a click on it changing nothing, no input under it, its
   file's name a link that Tab reaches and Enter opens, in a dark, a light and a high contrast theme, on the stand-in
   claude program (lib/claude-read-row.js). */
module.exports = {
  order: 3860,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-read-row').run({ page, call, check, shot, until, folder: p.folder, root }),
};
