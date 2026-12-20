// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The ring round the request card's box for other words and the question card's box for an answer of one's own
   while the focus is in them: the edge in the focus colour inside a 2px ring of it in both high contrast themes,
   the page's accent 1px in a dark and a light one, on the stand-in claude program, and an OpenCode page's request
   card without the box on the fake backend (lib/claude-hc-box-ring.js). */
module.exports = {
  order: 3550,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-hc-box-ring').run({ page, call, check, shot, until, folder: p.folder, root }),
};
