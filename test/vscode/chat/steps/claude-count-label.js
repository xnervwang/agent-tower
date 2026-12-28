// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a screen reader says for the count of a call's row on a Claude Code and an OpenCode page, an image named "1 line
   added, 1 removed" or a new file's "3 lines added", in a dark and a light theme, on the stand-in claude program
   (lib/claude-count-label.js). */
module.exports = {
  order: 2720,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-count-label').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
