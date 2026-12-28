// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The name a scheduled task shows for its conversation follows the conversation's rename, in a window of its own: the
   view's rows, the approval card on the chat page, the history tab and an open form, and the title the host keeps
   (lib/scheduled-rename.js). */
module.exports = {
  order: 1812,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-rename').run({ check, shot, until, sleep, ownWindow, root }),
};
