// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where the keyboard goes when an approval comes in while the user types in the box, and what Enter does then, on
   Codex's own page and on Agent Tower's (lib/cx-approval-typed.js). */
const approvalTyped = require('../lib/cx-approval-typed');
module.exports = {
  order: 6560,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, OUT, compared, p }) => approvalTyped.run({ page, call, ext, check, shot, until, sleep, out: OUT, prepared: compared, user: p.user }),
};
