// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's Sandbox dialog scrolling inside as the Status dialog does, 600px wide, and the keys that scroll both,
   in a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-sandbox-scroll.js). */
module.exports = {
  order: 2540,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-sandbox-scroll').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
