// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A scheduled task that runs a script, asked for by a model, in a window of its own: its card and approval dialog with
   what runs and the script whole, its runs waking another conversation, and its approval asked for again once the
   script changed (lib/scheduled-model-command.js). */
module.exports = {
  order: 1828,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-model-command').run({ check, shot, until, sleep, ownWindow, root }),
};
