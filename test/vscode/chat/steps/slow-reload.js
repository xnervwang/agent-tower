// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 750,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, w, ext, check, shot, until, sleep, frameWith, chatUris, front, p }) => require('../lib/slow-reload').run({ page, call, callNext: w.callNext, ext, check, shot, until, sleep, frameWith, reload: w.reload, chatUris, front, user: p.user }),
};
