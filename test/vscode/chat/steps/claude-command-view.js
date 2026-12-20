// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The view of Claude Code's command card as the Claude Code panel works it out, the page less the blocks under the
   card and the panel's button to the latest message, and the command box's height at most from it, on two page
   heights and in a dark and a light theme, on the stand-in claude program (lib/claude-command-view.js). */
module.exports = {
  order: 3290,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-command-view').run({ page, call, check, shot, until, folder: p.folder, root }),
};
