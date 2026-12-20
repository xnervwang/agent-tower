// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The dot before the title of a request's card and before the headers of a question's card folded to them, and a
   folded title on one line cut with an ellipsis, as the Claude Code panel's new look draws them, in Dark 2026, Light
   2026 and both high contrast themes, on the stand-in claude program (lib/claude-folded-dot.js). */
module.exports = {
  order: 3420,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-folded-dot').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
