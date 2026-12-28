// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Agent Tower's notices, other conversations' messages and hand-offs as they are delivered, queued, held and in
   Codex's queue, on a Claude Code, a Codex and an OpenCode page: Agent Tower's card with a line for each conversation,
   and each sender's message, without the words meant for the model (lib/notice-cards.js). */
module.exports = {
  order: 5865,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/notice-cards').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
