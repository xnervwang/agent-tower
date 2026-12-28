// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A follow-up queued while a turn runs, through a window reload, on Codex's own page and on Agent Tower's Codex page,
   both on the codex of Codex's extension (lib/cx-queue-reload-official.js). */
module.exports = {
  order: 6730,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT, page, call, w }) => require('../lib/cx-queue-reload-official').run({ ...corpusT, page, call, win: w }),
};
