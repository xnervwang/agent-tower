// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The folder a Write's request card names for a path with a ".." name past the conversation's folder: in full, on
   the stand-in claude program (lib/claude-card-folder-climbs.js). */
module.exports = {
  order: 4000,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-card-folder-climbs').run({ page, call, check, shot, until, folder: p.folder, root }),
};
