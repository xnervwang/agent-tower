// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Bypass permissions picked on a Claude Code page whose program started before the setting allowed it: the
   program refuses, the mode stays, the conversation gets Claude Code's line and the program keeps running
   (lib/claude-bypass-refused.js). */
module.exports = {
  order: 5770,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-bypass-refused').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
