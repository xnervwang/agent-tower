// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code row whose folder is written whole from the root: after the file's name while it fits there with the
   room its first line keeps for the row's words, else from the next line, those words at the end of its first
   line, in a dark and a light theme, on the stand-in claude program (lib/claude-whole-folder.js). */
module.exports = {
  order: 3940,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-whole-folder').run({ page, call, check, shot, until, folder: p.folder, root }),
};
