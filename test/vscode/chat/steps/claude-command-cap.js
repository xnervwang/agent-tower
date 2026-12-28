// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long command held in its box on Claude Code's command card with a row under it, scrolled by the row's button,
   and one given more room to show whole, as the Claude Code panel holds them, in a dark, a light and a high contrast
   theme, on the stand-in claude program (lib/claude-command-cap.js). */
module.exports = {
  order: 2130,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-cap').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
