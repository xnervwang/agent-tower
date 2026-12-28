// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 5640,
  needs: [],
  runs: ['fake'],
  run: ({ routeArgs }) => require('../lib/window-route').run({ ...routeArgs, host: false }),
};
