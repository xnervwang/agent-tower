// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code conversation's failed turns: only the latest failed row keeps Copy, Bookmark and Try again at rest,
   its Bookmark keeps it among the bookmarks, and Try again sends what the panel sends, on the stand-in claude
   program (lib/claude-failed-rows.js). */
module.exports = {
  order: 4310,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-failed-rows').run({ page, call, check, shot, until, folder: p.folder, root }),
};
