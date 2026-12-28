// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Failed edits' and writes' rows: Failed in a pill at the head's right, the panel's sentence for why under it with
   the program's words folded in one box above the change's lines, a read of a folder's sentence, in a dark, a light
   and a high contrast theme, on the stand-in claude program (lib/claude-edit-failure.js). */
module.exports = {
  order: 3180,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-edit-failure').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
