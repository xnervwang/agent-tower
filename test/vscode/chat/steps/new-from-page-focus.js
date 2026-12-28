// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Ctrl+N with a Claude Code tab in front and the keyboard in the Explorer, then in the bottom panel's Output,
   opening a new chat tab and no Untitled editor, on the stand-in claude program (lib/new-from-page-focus.js). */
module.exports = {
  order: 4250,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/new-from-page-focus').run({ page, call, check, shot, until, folder: p.folder, root }),
};
