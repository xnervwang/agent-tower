// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A model's delete of a scheduled task, in a window of its own: the task its conversation made goes, and the one the user
   made is paused with a notification whose Keep puts it back and whose Delete removes it
   (lib/scheduled-model-delete.js). */
module.exports = {
  order: 1815,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-model-delete').run({ check, shot, until, sleep, ownWindow, root }),
};
