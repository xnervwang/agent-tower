// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code conversation's compaction line and plan bar under the pointer, a slash command's name in a message
   and the Agent map's running marks, as the Claude Code panel's new look draws them, in a dark, a light and the high
   contrast theme, on the stand-in claude program (lib/claude-map-states.js). */
module.exports = {
  order: 4760,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-map-states').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
