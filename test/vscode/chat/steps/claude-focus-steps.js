// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Focus view's one fold for a turn of thirteen steps, thoughts among the calls: one row while the model thinks, while
   the last command runs and once the turn has ended, its one time line, its steps on a click and the click in the
   extension's log, on the stand-in claude program (lib/claude-focus-steps.js). */
const path = require('path');
module.exports = {
  order: 5795,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root, ID }) => require('../lib/claude-focus-steps').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root, logs: path.join(p.user, 'logs'), id: ID }),
};
