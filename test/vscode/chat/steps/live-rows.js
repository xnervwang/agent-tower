// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A thinking row that comes with its turn's start says Thinking… while the model thinks, on a Claude Code page (a
   turn the stand-in claude program begins on its own) and an OpenCode page; a call's and an answered question's
   time line, a span from its start to its end, has no seconds after it (lib/live-rows.js). */
module.exports = {
  order: 5180,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/live-rows').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
