// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Scheduled tasks of Antigravity conversations, on the stand-in agy, in a window of their own: the form's list and its
   Run while VS Code is closed, Run now's prompt and its folded line, a wider mode holding the run back, and a task that
   starts a new Antigravity conversation (lib/scheduled-antigravity.js). */
module.exports = {
  order: 1809,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-antigravity').run({ check, shot, until, sleep, ownWindow, root }),
};
