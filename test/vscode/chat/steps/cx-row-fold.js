// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What opens and folds each kind of row of a Codex conversation, and where the row then is, on Codex's own page and on
   Agent Tower's, in each conversation detail mode (lib/cx-row-fold.js). */
const rowFold = require('../lib/cx-row-fold');
module.exports = {
  order: 6550,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT, compared, p }) => rowFold.run({ page, call, check, shot, until, sleep, frameWith, out: OUT, prepared: compared, user: p.user }),
};
