// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The request cards the Claude Code panel words in its own way, on the stand-in claude program: a grep and a glob
   search outside the folder, each headed by its folder and with a box of what it searches for; a skill with what it
   may use and its description; the row under a long field's box with "End of text" and the field's end; a request
   whose call has no row, leaving nothing once answered; a plan's second answer, 4px in at its right; and an MCP
   server's link and form, with their answers side by side and no row once answered. In a dark and a light theme,
   with the row also in a high contrast one (lib/claude-own-cards.js). */
module.exports = {
  order: 5380,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-own-cards').run({ page, call, check, shot, until, folder: p.folder, root }),
};
