// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 5590,
  needs: [],
  runs: ['fake'],
  run: ({ hostReopen }) => require('../lib/cx-hostreopen').run(hostReopen('cx-hostreopen-off', false)),
};
