// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Words typed into a Claude Code request card's box for other words once its diff has opened by itself: the diff
   leaves the keyboard in the page, so that every key goes into the box, as on the Claude Code panel, on the stand-in
   claude program (lib/claude-card-box-typing.js). */
module.exports = {
  order: 6270,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-box-typing').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
