// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The line under the wordmark of a new Claude Code conversation's empty page, at most 280px wide so that it wraps
   where the Claude Code panel's does, in a dark and a light theme, on the stand-in claude program
   (lib/claude-empty-line.js). */
module.exports = {
  order: 4770,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-empty-line').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
