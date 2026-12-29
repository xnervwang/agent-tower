// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A scheduled task that runs a script and wakes a new conversation each time, asked for by a model, in a window of its
   own: its card with the warning, Approve on the card, and a run's result starting a new conversation
   (lib/scheduled-model-command-new.js). */
module.exports = {
  order: 1829,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-model-command-new').run({ check, shot, until, sleep, ownWindow, root }),
};
