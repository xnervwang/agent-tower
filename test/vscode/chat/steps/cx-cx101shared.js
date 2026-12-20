// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where a Codex page differs from the other two agents' pages in parts all three have: its header, its replies'
   actions when idle, a review's folded line, a patch's file rows, the / menu's Goal row, and a conversation open in
   another app (lib/cx-cx101shared.js). */
module.exports = {
  order: 5290,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101shared').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
