// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code conversation whose transcript is over 5 MiB opened from it: from its last compaction, the turns
   before it coming in above the compaction's line once Show older messages is pressed, the line staying in sight;
   written under 5 MiB, opened whole; with a corpus, two of its compacted conversations too (lib/claude-older-pages.js). */
module.exports = {
  order: 3040,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root, corpus }) => require('../lib/claude-older-pages').run({ page, call, check, shot, until, frameWith, folder: p.folder, root, home: p.home, corpus }),
};
