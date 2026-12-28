// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const path = require('path');
module.exports = {
  order: 1250,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, check, shot, until, sleep, frameWith, real, p, ID }) => require('../lib/part-broken').run({ page, call, check, shot, until, sleep, frameWith, real, logs: path.join(p.user, 'logs'), id: ID }),
};
