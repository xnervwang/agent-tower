// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Codex's settings suggestion in place of the message box, with the information and sound buttons and the context
   ring under it, its text as Codex's page has it, and its line in the log while it waits and once it is answered
   (lib/cx-cx101settings.js). */
module.exports = {
  order: 6220,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101settings').run({ page, call, check, shot, until, sleep, frameWith }),
};
