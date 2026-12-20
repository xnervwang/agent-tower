// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Open diff on a Claude Code page's Edit rows about 346 pixels wide: none, and no arrow, while an Edit's request
   waits; once done, the rounded square with a plus over a minus the panel draws, the icon size in the quiet ink, its
   right edge 6px before the counts; none while the row's change is folded away; in a dark, a light and a high
   contrast theme, on the stand-in claude program (lib/claude-open-diff.js). */
module.exports = {
  order: 2750,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-open-diff').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
