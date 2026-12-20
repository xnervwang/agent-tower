// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's command menu filtered by words as the Claude Code panel lists it, Report a problem under
   Support, and the Slash commands dialog /skills opens with the skills first, in a dark and a light theme, on the
   stand-in claude program (lib/claude-menu-rows.js). */
module.exports = {
  order: 5880,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-menu-rows').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
