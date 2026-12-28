// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The dot of a Claude Code call and answered question on its name's line, below the time line written over the
   name, and on the row's first line where the settings leave that line nothing, the gaps of the line down the rows
   around it, in a dark and a light theme, on the stand-in claude program (lib/claude-dot-line.js). */
module.exports = {
  order: 3870,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-dot-line').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
