// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The room a Claude Code page leaves under the last row of its log, and under boxed rows before a reply, on the
   stand-in claude program (lib/log-end-room.js). */
module.exports = {
  order: 6200,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/log-end-room').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
