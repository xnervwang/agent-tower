// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A shell call's row on a Codex page with the marks a Claude Code page gives it: a failed command's exit code pill,
   the arrows on the rows a wrapped command runs onto, and the box round a character that reverses the text's
   direction (lib/cx-cx101shared4.js). */
module.exports = {
  order: 5890,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101shared4').run({ page, call, check, shot, until, sleep, frameWith }),
};
