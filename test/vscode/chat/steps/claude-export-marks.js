// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Export session's check and cross drawn in lines, its answers' focus ring and their edges under the pointer, and the
   same for "Switch to bypass permissions?", in dark, light and high contrast themes, on the stand-in claude program
   (lib/claude-export-marks.js). */
module.exports = {
  order: 2330,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-export-marks').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
