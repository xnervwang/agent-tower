// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The lines of an edit's or a write's row once its request is answered, side by side and in one column, a declined
   one not applied, and a reply's code block in the same colours, in a dark and a light theme, on the stand-in claude
   program (lib/claude-row-diff.js). */
module.exports = {
  order: 1880,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-row-diff').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
