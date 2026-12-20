// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The rail on the right of a Codex page beside the log's scrollbar, its buttons' sizes and the column ending clear of
   it, on the stand-in app-server (lib/cx-jumpbar.js). */
module.exports = {
  order: 4210,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-jumpbar').run({ page, call, check, shot, until, sleep, frameWith }),
};
