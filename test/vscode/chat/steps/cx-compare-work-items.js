// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const compare = require('../lib/cx-compare');
module.exports = {
  order: 6530,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, OUT, compared }) => compare.run({ page, call, check, shot, until, sleep, out: OUT, prepared: compared }, 'cx-compare-work-items'),
};
