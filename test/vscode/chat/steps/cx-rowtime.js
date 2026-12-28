// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation Codex took in from a transcript and has not opened since: its time under a new Codex page's
   Recent sessions, on its session list row and in that row's hover is when its last turn ended (lib/cx-rowtime.js). */
module.exports = {
  order: 5600,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root }) => require('../lib/cx-rowtime').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
