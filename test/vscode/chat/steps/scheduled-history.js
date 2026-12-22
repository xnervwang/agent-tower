// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A scheduled task's whole history of runs in a tab of the editor area, in a window of its own: Show All Runs, the
   pages, a run that comes while another page is shown and while the first is, a narrow tab, and Open Conversation
   (lib/scheduled-history.js). */
module.exports = {
  order: 1811,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-history').run({ check, shot, until, sleep, ownWindow, root }),
};
