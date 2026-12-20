// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Implement this plan? on an OpenCode page after a turn in plan mode: No, a stopped and a failed turn, and Yes, which
   switches to build and sends once, on the fake backend (lib/opencode-implement-plan.js). */
module.exports = {
  order: 4110,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep }) => require('../lib/opencode-implement-plan').run({ page, call, check, shot, until, sleep }),
};
