// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The prompt cache's clock once the cache is cold, its icon alone in a box 20 by 26 pixels as the Claude Code panel's
   new look draws it, after the context ring under the message box of a Claude Code page in a side bar 240, 300 and
   344 pixels wide, in a dark and a light theme, on the fake backend (lib/claude-cache-clock-room.js). */
module.exports = {
  order: 2940,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p }) => require('../lib/claude-cache-clock-room').run({ page, call, ext, check, shot, until, sleep, folder: p.folder }),
};
