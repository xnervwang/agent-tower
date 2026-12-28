// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys and the folding of a Claude Code question's card, on the stand-in program (lib/claude-ask-keys-fold.js). */
module.exports = {
  order: 4390,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-keys-fold').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
