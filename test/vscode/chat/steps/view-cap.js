// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A tab kept open on a long conversation of each agent puts its earliest turns back behind Show older messages as
   turns come in, and brings them back as they were (lib/view-cap.js). */
module.exports = {
  order: 1475,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT, p }) => require('../lib/view-cap').run({ page, call, check, shot, until, sleep, frameWith, out: OUT, folder: p.folder }),
};
