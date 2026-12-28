// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box for an answer of one's own on Claude Code's question card, once Other is picked, as the Claude Code panel
   draws it: its place and size, its placeholder, words, edge, ring and fill with the focus in it and elsewhere, in a
   dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-other-box.js). */
module.exports = {
  order: 2560,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-other-box').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
