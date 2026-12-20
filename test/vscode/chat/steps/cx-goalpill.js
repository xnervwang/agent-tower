// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation's agent map pill for a paused and a blocked goal on a line of its own under the row of buttons,
   at its right end, at widths from 262 to 786px (lib/cx-goalpill.js). */
/* A Codex conversation's agent map pill for a paused and a blocked goal, at widths from 262 to 786px: after the
   context ring on the single line at 786; after the ring at the right end of the line under the row from 440 to
   566; at the right end of the model's line at 346 and 393; and on a line of its own under the buttons at 262.
   Then the goal is cleared, once its button's fill under the pointer has been read, so that a later step starts
   without a goal (lib/cx-goalpill.js). */
module.exports = {
  order: 5100,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-goalpill').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
