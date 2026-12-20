// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Jump to bottom on each agent's page once the log's rows change height with no scroll: a row grown and made short
   again, a row put in and taken out, the clicks that shrink them kept to themselves as Show less keeps its own
   (lib/to-bottom-resize.js). */
module.exports = {
  order: 1920,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/to-bottom-resize').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
