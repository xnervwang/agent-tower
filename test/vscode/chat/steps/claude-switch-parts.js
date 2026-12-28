// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The tracks of a Claude Code page's switches and the knob of one that is on, as the Claude Code panel's new look
   draws them in the model popup and the command menu, in a dark, a light and a high contrast theme and with the
   system's forced colours, on the stand-in claude program (lib/claude-switch-parts.js). */
module.exports = {
  order: 2660,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-switch-parts').run({ page, call, check, shot, until, folder: p.folder, root }),
};
