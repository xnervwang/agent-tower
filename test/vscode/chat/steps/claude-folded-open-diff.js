// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Open diff, or Open in editor, in the head of a Claude Code change's row while its request waits with its card
   folded, as the Claude Code panel's new look has it then: placed and coloured as its count, it opens the request's
   change, the request still waiting; in a dark and a light theme, on the stand-in claude program
   (lib/claude-folded-open-diff.js). */
module.exports = {
  order: 3900,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-folded-open-diff').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
