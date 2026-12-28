// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode request card left by Esc on its answers, by Esc in the message box and by Stop, as on a Claude Code
   page: Esc on the card denies the request, the other two stop the turn, on the fake backend
   (lib/opencode-request-escape.js). */
module.exports = {
  order: 4080,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until }) => require('../lib/opencode-request-escape').run({ page, call, check, shot, until }),
};
