// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Slash commands dialog's filter, with no fill of its own but the dialog's well in a dark theme and 26px high,
   and the dialog's ground, worked out from the editor's background in a light theme's side bar, in the side bar
   and in a tab, in a dark, a light and the two high contrast themes, on the stand-in claude program
   (lib/claude-slash-filter.js). */
module.exports = {
  order: 3080,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, p, root }) => require('../lib/claude-slash-filter').run({ page, call, ext, check, shot, until, folder: p.folder, root }),
};
