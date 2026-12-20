// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 630,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, chatUris, p }) => require('../lib/next-conversation').run({ page, call, ext, check, shot, until, sleep, chatUris, folder: p.folder }),
};
