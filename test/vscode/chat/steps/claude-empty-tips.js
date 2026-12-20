// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The empty page of a new Claude Code conversation after a message has been sent: one of the Claude Code panel's
   tips under the wordmark, with its keys drawn as key caps (lib/claude-empty-tips.js). */
module.exports = {
  order: 6050,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-empty-tips').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
