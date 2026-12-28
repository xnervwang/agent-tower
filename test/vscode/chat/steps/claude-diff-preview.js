// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The dialog of the change a Claude Code call proposes while its request waits with its card folded to its title,
   opened from the row's change by a click or Enter: its place, look, focus and how it closes, in a dark, a light and
   a high contrast theme, on the stand-in claude program (lib/claude-diff-preview.js). */
module.exports = {
  order: 4880,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root }) => require('../lib/claude-diff-preview').run({ page, call, check, shot, until, frameWith, folder: p.folder, root }),
};
