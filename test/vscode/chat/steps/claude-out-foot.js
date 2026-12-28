// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The end of a long command output and a command's rows on a Claude Code page, in Dark Modern, Light Modern and High
   Contrast, on the stand-in claude program (lib/claude-out-foot.js). */
module.exports = {
  order: 5760,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-out-foot').run({ page, call, check, shot, until, folder: p.folder, root }),
};
