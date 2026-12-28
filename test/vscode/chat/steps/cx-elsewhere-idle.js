// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation the terminal interface opens after Stop Background Conversations is marked open there (lib/cx-elsewhere-idle.js). */
module.exports = {
  order: 5620,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/cx-elsewhere-idle').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
