// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An open command request on a Codex page 262 and 400 pixels wide, its fold button on the title's first line
   (lib/cx-cardfold.js). */
module.exports = {
  order: 4710,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cardfold').run({ page, call, check, shot, until, sleep, frameWith }),
};
