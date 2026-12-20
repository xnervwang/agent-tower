// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Write of a new file on Claude Code's request card and on its row drawn as a whole file, its lines numbered with
   no fill and no plus sign, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-whole-file.js). */
module.exports = {
  order: 2060,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-whole-file').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
