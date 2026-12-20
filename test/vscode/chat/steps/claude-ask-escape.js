// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Esc on a waiting Claude Code question card, the focus on an option or in its Other box, on cards of one and two
   questions, in a tab and in the secondary side bar: the program gets the answer Claude Code's panel sends, a
   denial that asks to interrupt, and no separate interrupt request; the question's row says Declined; the turn's
   end follows the program: its reply and no Interrupted row when the program goes on, one Interrupted row when it
   stops; and so again once the conversation is opened from its transcript, on the stand-in claude program
   (lib/claude-ask-escape.js). */
module.exports = {
  order: 3780,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-ask-escape').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
