// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code request that comes before the first message, as the Claude Code panel's new look lays it out: the
   auto mode line stays over the card, and the card's view takes off the bar's blocks but not the button to the
   latest message, in a dark and a light theme and in Manual, on the stand-in claude program asking first
   (lib/claude-ask-first-view.js). */
module.exports = {
  order: 3680,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root }) => require('../lib/claude-ask-first-view').run({ page, call, check, shot, until, frameWith, folder: p.folder, root }),
};
