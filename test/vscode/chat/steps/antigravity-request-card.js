// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An Antigravity conversation's requests to edit and to write a file: their questions and file lines, the answer the
   focus lights and Enter gives, and a denial with words that join the turn, on the stand-in agy
   (lib/antigravity-request-card.js). */
module.exports = {
  order: 6910,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, root }) => require('../lib/antigravity-request-card').run({ page, call, check, shot, until, sleep, root }),
};
