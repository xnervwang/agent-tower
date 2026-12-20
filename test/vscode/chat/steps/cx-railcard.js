// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The rail of a Codex page next to an open request just above the message box: a command's approval, a change to a
   file's, an MCP server's form and Codex's suggestion of settings, in a tab and in the secondary side bar, no
   button of the card under the rail, and, in a window too short for the rail above the request, the rail hidden and
   the card as wide as the message box until the window is tall again or the request is answered
   (lib/cx-railcard.js). */
module.exports = {
  order: 6280,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-railcard').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
