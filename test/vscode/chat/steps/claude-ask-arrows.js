// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The arrow keys on Claude Code's question card, which move the focus between the answers and pick none, Enter and
   Space picking, as the Claude Code panel's new look takes them, in a dark, a light and a high contrast theme, on the
   stand-in claude program (lib/claude-ask-arrows.js). */
module.exports = {
  order: 2580,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-arrows').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
