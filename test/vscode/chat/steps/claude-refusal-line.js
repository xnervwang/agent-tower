// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A shell call a deny rule, a hook or Don't ask mode refused keeps the line over the row that says why, in a dark and
   a light theme, on the stand-in claude program (lib/claude-refusal-line.js). */
module.exports = {
  order: 4630,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-refusal-line').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
