// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Agent Tower's notice, the hand-off a supervisor got, the same hand-off another conversation passed on and another
   conversation's message, on a Claude Code, a Codex and an OpenCode page: the notice's folded line opens in place to
   one block, a line for the conversation, with a chevron at its corner that folds it back, and each hand-off is a
   message of the conversation that handed it on (lib/notice-fold.js). */
module.exports = {
  order: 5860,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/notice-fold').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
