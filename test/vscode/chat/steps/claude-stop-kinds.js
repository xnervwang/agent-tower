// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The ways of leaving a Claude Code request card that waits: Stop with words in its box ends the row in Interrupted,
   Esc in the box, with words or without, ends it in Declined, the words going to the message box either way and
   not into the result; opened again from the transcript all three end in Declined, in a dark and a light theme, on
   the stand-in claude program (lib/claude-stop-kinds.js). */
module.exports = {
  order: 3620,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-stop-kinds').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, home: p.home }),
};
