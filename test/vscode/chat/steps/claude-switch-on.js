// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The track of a switch that is on as the Claude Code panel fills it, the effort slider's fill, and Ultracode's in
   its purple in the model menu and the command menu, in a dark, a light and two high contrast themes, on the
   stand-in claude program (lib/claude-switch-on.js). */
module.exports = {
  order: 3110,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-switch-on').run({ page, call, check, shot, until, folder: p.folder, root }),
};
