// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The thumbs of a Claude Code page's scroll bars in the colours of the Claude Code panel's new look, the log's, the
   command menu's, the model popup's and the Status dialog's, in a dark, a light and both high contrast themes, and in the user's own colour from their settings, on the stand-in claude
   program (lib/claude-scrollbar-colors.js). */
module.exports = {
  order: 3260,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-scrollbar-colors').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
