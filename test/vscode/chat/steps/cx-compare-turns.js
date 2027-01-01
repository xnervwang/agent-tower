// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Its share of the comparison cases of lib/cx-compare.js (STEPS): the rest of compare/user-side.js, the notices Agent
   Tower adds, handoffs, compaction, a turn's ends and its session's errors, a review, a model change and forks. */
const compare = require('../lib/cx-compare');
module.exports = {
  order: 6525,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, OUT, compared }) => compare.run({ page, call, check, shot, until, sleep, out: OUT, prepared: compared }, 'cx-compare-turns'),
};
