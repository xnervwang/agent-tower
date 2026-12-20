// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation's goal bar above Work locally, as Codex's rail has it above its message box, and its Goal
   achieved line: the line's colours, its own line when the reply's row has no room for it, and its removal once a
   new goal is set (lib/cx-cx101goal2.js). */
module.exports = {
  order: 5710,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101goal2').run({ page, call, check, shot, until, sleep, frameWith }),
};
