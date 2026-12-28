// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The folder a Claude Code Write's request card names when the path has two separators or a "." name between two
   of its names, written with one separator as the Claude Code panel writes it, its hover the path as asked, in a
   dark and a light theme, on the stand-in claude program (lib/claude-card-folder-runs.js). */
module.exports = {
  order: 3560,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-card-folder-runs').run({ page, call, check, shot, until, folder: p.folder, root }),
};
