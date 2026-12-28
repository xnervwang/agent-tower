// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode conversation's wake-up: due, it goes once the conversation has settled after a turn, marked Scheduled
   wake-up, and its Agent map lists it with Remove (lib/opencode-wakeup.js). */
module.exports = {
  order: 5520,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep }) => require('../lib/opencode-wakeup').run({ page, call, check, shot, until, sleep }),
};
