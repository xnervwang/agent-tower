// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code reply's Copy and Bookmark (24px, 16px icon, no gap, 5px left of the words, quiet ink), its time line
   at the start of the words' line at 600 and 500 pixels, a heading-first reply's time in the strong ink and an image's
   4px corner, in a dark and a light theme, on the stand-in claude program (lib/claude-reply-tail.js). */
module.exports = {
  order: 4290,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-reply-tail').run({ page, call, check, shot, until, folder: p.folder, root }),
};
