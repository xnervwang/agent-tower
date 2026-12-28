// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The header of a Claude Code conversation in a tab as the panel's new look draws it: its 28px buttons 2px apart
   with marks drawn in lines and the panel's names, "Untitled" with a pencil under the pointer, and a rename from
   the title's box, in Dark 2026 and Light 2026, on the stand-in claude program (lib/claude-page-head.js). */
module.exports = {
  order: 4220,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-page-head').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
