// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code request card 6px over the message box, open and folded, its ground under its shadow and the bar's
   strip clear while it waits, and the button to the latest message 8px over it, in Dark 2026, Light 2026 and both
   high contrast themes, on the stand-in claude program (lib/claude-card-gap.js). */
module.exports = {
  order: 4020,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-gap').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
