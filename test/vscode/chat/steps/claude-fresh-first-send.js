// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The first Claude Code conversation in a new home folder, its message sent the moment the folder is trusted and
   before the program has listed its models: the message reaches the program in auto mode and the page says Auto, on
   the stand-in claude program (lib/claude-fresh-first-send.js). */
module.exports = {
  order: 2770,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, root }) => require('../lib/claude-fresh-first-send').run({ page, call, check, shot, until, frameWith, root }),
};
