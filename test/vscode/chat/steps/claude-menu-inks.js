// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's model menu and mode menu in the Claude Code panel's new look's inks: the model in use named in
   the strong ink while another row is lit, the Effort row lit by the pointer over its slider, a drawn check; the mode
   menu's shadow, lines, inks and Plan's icon, and the message box keeping its focus edge while it is open, in a dark
   and a high contrast theme, on the stand-in claude program (lib/claude-menu-inks.js). */
module.exports = {
  order: 4640,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-menu-inks').run({ page, call, check, shot, until, folder: p.folder, root }),
};
