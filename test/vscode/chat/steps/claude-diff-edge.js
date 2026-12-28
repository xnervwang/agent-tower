// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The left edge of a change's lines on Claude Code's request card and on its row: 10px before every line's text, a
   clear 2px edge for a line added or removed, in a high contrast theme a green or red bar and a red line over and
   under a run of removed lines in one column, none for a whole file or a declined edit, in a dark, a light and a high
   contrast theme, on the stand-in claude program (lib/claude-diff-edge.js). */
module.exports = {
  order: 2340,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-edge').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
