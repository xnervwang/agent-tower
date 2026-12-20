// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's prompt suggestion in the empty message box as the Claude Code panel's new look draws it, its words in
   italics and the Tab key that takes it after them while the box has the keyboard, in a dark, a light and both high
   contrast themes, on the stand-in claude program (lib/claude-suggestion-key.js). */
module.exports = {
  order: 3360,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-suggestion-key').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
