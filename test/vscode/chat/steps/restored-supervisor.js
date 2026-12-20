// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const path = require('path');
module.exports = {
  order: 1430,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p }) => require('../lib/restored-supervisor').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, plans: path.join(p.agentHome, 'plans') }),
};
