// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Whether the parts of Codex's own page jump where Agent Tower's Codex page's do, read the same way on the same
   conversations and the same turn of a stand-in model (lib/cx-jumps-compare.js). After cx-compare: its live cases
   send turns into the long conversation, which cx-compare pictures as it was written. */
const jumpsCompare = require('../lib/cx-jumps-compare');
module.exports = {
  order: 6540,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, OUT, compared }) => jumpsCompare.run({ page, call, check, shot, until, sleep, out: OUT, prepared: compared }),
};
