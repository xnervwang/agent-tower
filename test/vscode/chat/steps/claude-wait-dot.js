// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The dot of a Claude Code page's row that waits for your answer, a call's permission request and a question, in
   the Claude Code panel's pending blue with its ring, in a dark, a light and both high contrast themes, on the
   stand-in claude program (lib/claude-wait-dot.js). */
module.exports = {
  order: 3410,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-wait-dot').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
