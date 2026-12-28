// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The same measure of a key typed into the box on Claude Code's own panel and on Agent Tower's Claude Code page, for
   the comparison (lib/typing-lag.js). */
module.exports = {
  order: 6650,
  needs: [],
  runs: ['fake'],
  run: ({ ccT }) => require('../lib/typing-lag').run({ ...ccT, official: true }),
};
