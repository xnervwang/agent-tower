// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The placeholders of the request card's box for other words and of the question card's box for Other cut with an
   ellipsis when the box is too narrow, as the Claude Code panel's new look cuts them, in a dark, a light and a high
   contrast theme, on the stand-in claude program (lib/claude-placeholder-ellipsis.js). */
module.exports = {
  order: 2600,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-placeholder-ellipsis').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
