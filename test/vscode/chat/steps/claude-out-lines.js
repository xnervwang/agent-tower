// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A command's output line by line on a Claude Code page about 393 pixels wide: a line kept on one row cut short with
   an ellipsis, the last line of a script's output or all of a short one wrapping, Show more under a box with
   something cut and every line wrapping after it, in a dark and a light theme, on the stand-in claude program
   (lib/claude-out-lines.js). */
module.exports = {
  order: 3230,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-out-lines').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
