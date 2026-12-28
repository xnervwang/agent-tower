// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where the focus goes when Next question, Left or Right changes the question shown on Claude Code's question card,
   as on the Claude Code panel: on to its picked answer, else its first, in a dark, a light and a high contrast
   theme, on the stand-in claude program (lib/claude-ask-turn-focus.js). */
module.exports = {
  order: 3470,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-turn-focus').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
