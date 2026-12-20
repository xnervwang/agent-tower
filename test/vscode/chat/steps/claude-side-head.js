// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The header of a Claude Code conversation in the secondary side bar as the Claude Code panel's new look draws it
   there: the title and Bookmarks alone, 28px high with no hairline, not drawn before a title; the title renamed in
   its box, in Dark 2026 and Light 2026, on the stand-in claude program (lib/claude-side-head.js). */
module.exports = {
  order: 5000,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, p, root }) => require('../lib/claude-side-head').run({ page, call, ext, check, shot, until, folder: p.folder, root }),
};
