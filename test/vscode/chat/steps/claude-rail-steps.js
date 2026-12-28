// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The line down a turn's steps on a Claude Code page: a one-line remark before its call a step on it, the line running
   past a subagent's report and a background command's end between two steps, a call a hook refused with the warning
   dot, and Focus view's row of its run saying it was blocked (lib/claude-rail-steps.js). */
module.exports = {
  order: 3871,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/claude-rail-steps').run({ page, call, check, shot, until, sleep, frameWith }),
};
