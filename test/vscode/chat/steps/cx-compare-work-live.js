// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Its share of the comparison cases of lib/cx-compare.js (STEPS): the work items only a running turn shows, each with
   a turn on the model stand-in. */
const compare = require('../lib/cx-compare');
module.exports = {
  order: 6535,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, OUT, compared }) => compare.run({ page, call, check, shot, until, sleep, out: OUT, prepared: compared }, 'cx-compare-work-live'),
};
