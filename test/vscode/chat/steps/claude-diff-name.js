// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a screen reader calls a change's lines on Claude Code's request cards and on the calls' rows: the card's box
   "Proposed change" and its lines named for the file, each row's change named for its file with "Not applied: " or
   "Stopped: " before it for a call that did not make it, in a dark and a light theme, on the stand-in claude program
   (lib/claude-diff-name.js). */
module.exports = {
  order: 2320,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-name').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
