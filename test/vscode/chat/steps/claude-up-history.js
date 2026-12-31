// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Up in a new Claude Code or OpenCode conversation brings back what was typed in another of its kind (lib/up-history.js). */
module.exports = {
  order: 3530,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/up-history').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }, 'claude'),
};
