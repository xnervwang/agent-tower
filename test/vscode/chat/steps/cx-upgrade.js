// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation signed in with ChatGPT on the free plan has Upgrade for higher limits in its Settings menu,
   which asks VS Code to open ChatGPT's pricing page; on the Plus plan it has none (lib/cx-upgrade.js). */
module.exports = {
  order: 5570,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-upgrade').run({ page, call, check, shot, until, sleep, frameWith }),
};
