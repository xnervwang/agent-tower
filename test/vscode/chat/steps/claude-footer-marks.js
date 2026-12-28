// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The marks of the row under a new Claude Code conversation's message box drawn in lines, the empty send arrow's
   colour, the box's ground in a light theme and the row's focus ring with the box's edge at rest, in a dark and a
   light theme, and Tab through the row in the order it is seen with the model's name over the buttons, on the
   stand-in claude program (lib/claude-footer-marks.js). */
module.exports = {
  order: 4800,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-footer-marks').run({ page, call, check, shot, until, folder: p.folder, root }),
};
