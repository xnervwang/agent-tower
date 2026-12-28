// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box for other words on a Claude Code request card lit as its fourth answer while the focus is in it, none of
   the three then lit; holding words, "Enter" or "Enter to send" at its right and "Esc to cancel" at No's; left
   holding words it stays lit and has the focus back, left empty it gives the light and the focus back to Yes;
   Enter from the empty message box denies with its words, and Esc in it declines the request, its words going to
   the message box, as the Claude Code panel's new look has it, in a dark, a light and a high contrast theme, on the
   stand-in claude program (lib/claude-deny-box-lit.js). */
module.exports = {
  order: 3350,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-deny-box-lit').run({ page, call, check, shot, until, folder: p.folder, root }),
};
