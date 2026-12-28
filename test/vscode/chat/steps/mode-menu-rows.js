// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The mode menu of a Claude Code page and of an OpenCode page, laid out like the mode menu of the Claude Code
   panel's new look: its rows' heights and lines, every mode's line unwrapped, the head and its keys, and the mode
   pill's width. On the stand-in claude program and the run's OpenCode (lib/mode-menu-rows.js). */
module.exports = {
  order: 4650,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root, frameWith }) => require('../lib/mode-menu-rows').run({ page, call, check, shot, until, folder: p.folder, root, frameWith }),
};
