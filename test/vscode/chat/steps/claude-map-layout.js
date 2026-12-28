// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Agent map of a Claude Code conversation laid out as the Claude Code panel's new look lays it out: near the top
   of the page and 520px wide, the line under its title, this conversation's row without a section heading, its
   second line, and its details, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-map-layout.js). */
module.exports = {
  order: 2470,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-map-layout').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
