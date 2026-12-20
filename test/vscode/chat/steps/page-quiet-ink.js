// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Each agent's page in the Claude Code panel's quiet ink, in a dark, a light and a high contrast theme (lib/page-quiet-ink.js). */
module.exports = {
  order: 2620,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/page-quiet-ink').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
