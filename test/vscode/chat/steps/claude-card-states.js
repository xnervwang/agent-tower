// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The states of the Claude Code request that waits first: over the empty message box, folded to its title as it comes
   in over the box's words, in the box's place once opened, the box out of the page and back with its words and caret
   once it is answered, the next request opened after one answered there, with their views, groups, focus and keys, in
   a dark and a light theme, on the stand-in claude program (lib/claude-card-states.js). */
module.exports = {
  order: 3960,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-card-states').run({ page, call, check, shot, until, folder: p.folder, root }),
};
