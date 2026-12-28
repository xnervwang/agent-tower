// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long shell command of one line folded to four rows of its box with Show more and Open in editor under it, the
   command that ran and the same one declined, in a dark, a light and a high contrast theme; Show more and Show less,
   Open in editor opening the command alone; and a subagent's report formatted under Show as written in its details,
   on the stand-in claude program (lib/claude-command-fold.js). */
module.exports = {
  order: 5190,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-fold').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
