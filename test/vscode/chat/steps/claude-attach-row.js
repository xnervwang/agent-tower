// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The cards over a Claude Code conversation's message box share out their row, and a card narrowed below its width
   cuts its name short and keeps its extension, like the Claude Code panel's pills (lib/claude-attach-row.js). */
module.exports = {
  order: 6060,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-attach-row').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
