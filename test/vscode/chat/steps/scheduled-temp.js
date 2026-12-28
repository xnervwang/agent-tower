// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Scheduled tasks that start a new temporary conversation each time, on OpenCode, Claude Code and Codex, in a window of
   their own: the form's two Each time choices and Antigravity refused for the temporary one, the runs' countdown and
   deletion, Open Conversation making one the user's, Delete, and the deletion with VS Code closed
   (lib/scheduled-temp.js). */
module.exports = {
  order: 1813,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-temp').run({ check, shot, until, sleep, ownWindow, root }),
};
