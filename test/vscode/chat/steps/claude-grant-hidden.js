// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The characters that turn the direction of the text in what the second answer of a Claude Code request allows,
   written out as the Claude Code panel's new look writes them there, «U+202E» in a command's rule and <U+2066> in a
   folder and a path's rule, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-grant-hidden.js). */
module.exports = {
  order: 3570,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-grant-hidden').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
