// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The numbers on Claude Code's cards hidden while the focus is where a key types: the 4 before the request card's
   box for other words while the focus is in it, and a question's numbers while the focus is on Other or in its box,
   each keeping its place, as the Claude Code panel's new look hides them, in a dark, a light and a high contrast
   theme, on the stand-in claude program (lib/claude-focus-hides-number.js). */
module.exports = {
  order: 3010,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-focus-hides-number').run({ page, call, check, shot, until, folder: p.folder, root }),
};
