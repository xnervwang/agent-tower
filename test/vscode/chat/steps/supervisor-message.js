// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 320,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, chatUris, front, real }) => require('../lib/supervisor-message').run({ page, call, ext, check, shot, until, sleep, frameWith, chatUris, front, real }),
};
