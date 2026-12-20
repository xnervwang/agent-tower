// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long change held in its box on Claude Code's request card with a row under it, its box's focus ring, a call's row
   showing its first lines with a button for the rest, and a card with no command held to its room, as the Claude
   Code panel holds them, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-diff-cap.js). */
module.exports = {
  order: 3020,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-cap').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
