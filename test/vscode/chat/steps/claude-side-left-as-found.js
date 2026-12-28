// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A step that opens a conversation in the secondary side bar leaves the side bar closed when it found it closed, so
   that the steps after it have the editor area's room (lib/claude-side-left-as-found.js). */
module.exports = {
  order: 6090,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, p, root }) => require('../lib/claude-side-left-as-found').run({ page, call, ext, check, shot, until, folder: p.folder, root }),
};
