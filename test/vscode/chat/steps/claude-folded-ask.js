// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code question's card folded to its headers, 4px above and below them and 38.4px high, one question's
   header in the strong ink, as the Claude Code panel's new look folds it, in Dark 2026, Light 2026 and both high
   contrast themes, on the stand-in claude program (lib/claude-folded-ask.js). */
module.exports = {
  order: 3800,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-folded-ask').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
