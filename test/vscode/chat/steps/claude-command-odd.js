// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The characters of a command that do not show as what they are, each in a box of its own on Claude Code's command
   card, their lines not split into steps and the card's words on them for a screen reader, shown as a caution while
   the page is read out, as the Claude Code panel marks them, in a dark, a light and a high contrast theme, on the
   stand-in claude program (lib/claude-command-odd.js). */
module.exports = {
  order: 2810,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-odd').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
