// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The marks on a Claude Code call's row: a failed command's exit code pill, its last output line in the error ink and
   its box's edge in high contrast, a wrapped command's arrows and a shell call's name before what it does, in a dark,
   a light and a high contrast theme, on the stand-in claude program (lib/claude-call-marks.js). */
module.exports = {
  order: 4410,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-call-marks').run({ page, call, check, shot, until, folder: p.folder, root }),
};
