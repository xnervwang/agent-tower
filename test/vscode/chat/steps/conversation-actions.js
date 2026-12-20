// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 390,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, chatUris, front }) => require('../lib/conversation-actions').run({ page, call, ext, check, shot, until, sleep, frameWith, chatUris, front }),
};
