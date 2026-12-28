// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A quote in a Claude Code reply as the Claude Code panel's new look draws one: no fill, a 2px bar in the control
   edge colour, the words 10px in and one quoted line one line high, in a dark, a light and a high contrast theme, on
   the stand-in claude program (lib/claude-reply-quote.js). */
module.exports = {
  order: 4810,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-reply-quote').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
