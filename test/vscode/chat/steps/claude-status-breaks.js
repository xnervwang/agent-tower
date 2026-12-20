// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long value in Claude Code's Status dialog breaking after the slashes inside its words, as the Claude Code panel's
   new look breaks it, and written whole with VS Code's screen reader mode on, in a dark and a light theme, on the
   stand-in claude program (lib/claude-status-breaks.js). */
module.exports = {
  order: 2250,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-status-breaks').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
