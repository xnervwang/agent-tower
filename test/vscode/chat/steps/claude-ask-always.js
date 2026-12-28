// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The second answer under the main button (Submit answer) of Claude Code's question card, "Yes, and don't ask
   again", and what it tells the program (lib/claude-ask-always.js). */
module.exports = {
  order: 3510,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-always').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
