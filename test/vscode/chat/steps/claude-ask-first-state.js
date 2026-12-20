// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code request that comes before the conversation's first message: the command's description under its
   box, the conversation not running and the status bar saying it needs the user, the empty page over the card;
   once No answers it, the auto mode line and the empty page gone in that frame though no row comes, in a dark and a
   light theme, on the stand-in claude program inside helper/claude-ask-first.js (lib/claude-ask-first-state.js). */
module.exports = {
  order: 4030,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root }) => require('../lib/claude-ask-first-state').run({ page, call, check, shot, until, frameWith, folder: p.folder, root }),
};
