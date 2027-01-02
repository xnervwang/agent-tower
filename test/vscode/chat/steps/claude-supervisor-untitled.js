// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The Supervisor panel while a new Claude Code conversation with no message yet is in front: it shows "This new
   conversation manages no conversations". On the stand-in claude program (lib/claude-supervisor-untitled.js). */
module.exports = {
  order: 6120,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-supervisor-untitled').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
