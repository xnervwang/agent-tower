// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where "Creates the file." sits on a Write's request card for a new file, beside the folder or under it as the Claude
   Code panel's new look lays out the folder line, at several widths and in a dark, a light and a high contrast theme,
   on the stand-in claude program (lib/claude-creates-file.js). */
module.exports = {
  order: 2180,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-creates-file').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
