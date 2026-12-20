// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 5970,
  needs: [],
  runs: ['fake'],
  run: ({ listRows }) => require('../lib/claude-list-rows').run(listRows, 'claude-list-long-tail'),
};
