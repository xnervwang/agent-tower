// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Agent Tower's notice, a hand-off passed on, the hand-off a supervisor got and another conversation's message,
   opened on a Claude Code, a Codex and an OpenCode page: each folded line opens in place to one block with the
   message as it came and a chevron at its corner that folds it back (lib/notice-fold.js). */
module.exports = {
  order: 5860,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/notice-fold').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
