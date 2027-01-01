// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
const ccCompare = require('../lib/cc-compare');
module.exports = {
  order: 6621,
  needs: [],
  runs: ['fake'],
  run: ({ ccT }) => ccCompare.run(ccT, 'cc-compare-wide-marks'),
};
