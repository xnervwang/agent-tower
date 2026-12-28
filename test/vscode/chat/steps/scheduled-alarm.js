// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The alarm clock of a conversation a scheduled task will send to, on OpenCode, Claude Code, Codex and Antigravity, in a
   window of its own: before the title on its session list row and its chat tab, after the hourglass of a temporary one,
   the filter menu's Scheduled leaving only those rows, and Pause, Resume and Delete changing both at once
   (lib/scheduled-alarm.js). */
module.exports = {
  order: 1814,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-alarm').run({ check, shot, until, sleep, ownWindow, root }),
};
