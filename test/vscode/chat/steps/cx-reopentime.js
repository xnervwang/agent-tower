// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation opened again with no message sent keeps the time of its last message (lib/cx-reopentime.js). */
module.exports = {
  order: 4190,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, frameWith }) => require('../lib/cx-reopentime').run({ page, call, ext, check, shot, until, frameWith }),
};
