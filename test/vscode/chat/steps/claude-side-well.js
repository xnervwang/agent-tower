// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The page's well by where the page is, the editor's background in a light theme's side bar, and the model menu's
   switch drawn on it, on the stand-in claude program (lib/claude-side-well.js). */
module.exports = {
  order: 2430,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, p, root }) => require('../lib/claude-side-well').run({ page, call, ext, check, shot, until, folder: p.folder, root }),
};
