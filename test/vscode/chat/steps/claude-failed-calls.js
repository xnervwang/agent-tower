// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Failed calls' rows of every kind: Failed in the pill a failed Read has, on every row but a command's, which says
   its exit code; the box of a failed Glob, Grep, WebFetch, WebSearch or Skill shows the error's words alone; in a
   high contrast theme the box's edge is in the error text's colour; in four themes, on the stand-in claude program
   (lib/claude-failed-calls.js). */
module.exports = {
  order: 3190,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-failed-calls').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
