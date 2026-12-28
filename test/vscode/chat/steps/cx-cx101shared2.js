// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* More parts a Codex page shares with the other agents' pages: the Interrupted row of a stopped turn, a patch row's
   change in one column in a narrow box, and the fold, ink and time of your long message (lib/cx-cx101shared2.js). */
module.exports = {
  order: 5720,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101shared2').run({ page, call, check, shot, until, sleep, frameWith }),
};
