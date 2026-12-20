// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The knob of a switch that is off, in the model menu and the command menu, in the panel's quiet ink and drawn at four
   fifths of its size outside a high contrast theme, whole once the switch is on, in a dark, a light and a high contrast
   theme, on the stand-in claude program (lib/claude-switch-off-knob.js). */
module.exports = {
  order: 2270,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-switch-off-knob').run({ page, call, check, shot, until, folder: p.folder, root }),
};
