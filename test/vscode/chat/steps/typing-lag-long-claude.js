// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Step typing-lag's measure of a key, on conversations of up to 10,000 rows and on Claude Code's page alone
   (lib/typing-lag.js LONG_STEPS). It runs only when AGENT_TOWER_CHAT_UI_STEPS names it, before a release or after a
   change to how the page draws its log. */
module.exports = {
  order: 6501,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/typing-lag').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT, long: 'typing-lag-long-claude' }),
};
