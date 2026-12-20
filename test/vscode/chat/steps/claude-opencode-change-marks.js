// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode page's call rows counting their lines and marking a removed one as the Claude Code panel's new look
   does, "+1 −1" with a minus sign and a new file's "+3", in a dark and a light theme (lib/claude-opencode-change-marks.js). */
module.exports = {
  order: 2290,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/claude-opencode-change-marks').run({ page, call, check, shot, until, sleep, frameWith }),
};
