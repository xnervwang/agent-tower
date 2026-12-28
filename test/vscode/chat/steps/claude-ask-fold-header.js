// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A header clicked on Claude Code's question card folded to its head, as on the Claude Code panel's new look: the
   card opens first, the focus going on to the other question's picked answer, else its first, staying on the
   header of the question shown, and on to the fold button from the one question's header, in a dark, a light and
   a high contrast theme and from the keys, on the stand-in claude program (lib/claude-ask-fold-header.js). */
module.exports = {
  order: 3460,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-fold-header').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
