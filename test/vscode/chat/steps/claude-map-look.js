// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code conversation's agent map, drawn as in the Claude Code panel's new look: the pill's hover shows only
   the sentence, this conversation's row fits on one line, a Monitor gets a shell task's row and details, a
   subagent's details show its state, its report, its prompt folded and its tool calls after a dot, and on a narrow
   page the pill is lifted or squeezed; with an update every 16 ms, presses held 100 ms on a running command's fold,
   the pill's words and a running subagent's details still click them. On the stand-in claude program
   (lib/claude-map-look.js). */
module.exports = {
  order: 5320,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-map-look').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
