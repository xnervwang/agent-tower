// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 235,
  needs: [],
  runs: ['fake'],
  run: ({ call, check, until }) => require('../lib/chat-group-mixed').run({ call, check, until }),
};
