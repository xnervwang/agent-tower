// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Keyboard focus on a Claude Code page's call rows: the ring on a row's head and on No problems reported, a file
   name's reach, Request's ink and underline, and no Open diff while the focus is on an edit's count
   (lib/claude-call-focus.js). */
module.exports = {
  order: 6250,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-call-focus').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
