// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code conversation's menus use the Claude Code panel's words and marks: the program's /clear and its other
   names, a command's shorter words, the terminal's prompt, the lit row's text, and the Effort row's tooltips, with
   the slider's tooltip drawn by the page (lib/claude-menu-words.js). */
module.exports = {
  order: 6080,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-menu-words').run({ page, call, check, shot, until, folder: p.folder, root }),
};
