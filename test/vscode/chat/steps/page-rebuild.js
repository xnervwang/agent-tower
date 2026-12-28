// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const path = require('path');
module.exports = {
  order: 350,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, ext, check, shot, until, sleep, p }) => require('../lib/page-rebuild').run({ page, call, ext, check, shot, until, sleep, exts: p.exts, logs: path.join(p.user, 'logs') }),
};
