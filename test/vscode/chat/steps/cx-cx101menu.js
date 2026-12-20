// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex page's approval mode menu with Codex's rings, shadow and blur; Full access confirmed in the page with
   Codex's dialog; and Codex's hover, reversed in a light theme (lib/cx-cx101menu.js). */
module.exports = {
  order: 5700,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101menu').run({ page, call, check, shot, until, sleep, frameWith }),
};
