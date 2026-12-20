// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The line across the log where the model switched between turns, its words between two wavy lines in the quiet
   ink, as the Claude Code panel's new look draws it, with no pointer and no tooltip, in a dark, a light and both
   high contrast themes, on the stand-in claude program (lib/claude-switch-line.js). */
module.exports = {
  order: 3430,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-switch-line').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
