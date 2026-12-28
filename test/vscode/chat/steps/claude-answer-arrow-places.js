// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The second answer of a Claude Code request card ends in its arrow only when the grant may be kept in more than
   one place, the arrow opening the menu of places; a grant with no place to choose is its words alone, 4px in from
   its right end with no room kept for an arrow, in a dark and a light theme, on the stand-in claude program
   (lib/claude-answer-arrow-places.js). */
module.exports = {
  order: 3830,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-answer-arrow-places').run({ page, call, check, shot, until, folder: p.folder, root }),
};
