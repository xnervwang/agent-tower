// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row under each block of a reply on a Claude Code and an OpenCode page: no time line moves sideways while
   three blocks stream in and as the turn ends, every line starts at its words' edge, each block's Copy and Bookmark
   at its row's right end appear under the pointer and take a click at their centres, and Bookmark puts the block in
   the Bookmarks panel, whose entry brings the log back to it (lib/reply-row-marks.js). */
module.exports = {
  order: 3720,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/reply-row-marks').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
