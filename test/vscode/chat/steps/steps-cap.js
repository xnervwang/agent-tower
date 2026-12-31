// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long conversation of many calls lets the steps of its earlier turns go before its turns, with the line that says
   so and brings them back (lib/steps-cap.js). */
module.exports = {
  order: 1477,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT, p }) => require('../lib/steps-cap').run({ page, call, check, shot, until, sleep, frameWith, out: OUT, folder: p.folder }),
};
