// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's call rows as the Claude Code panel's new look draws them: a Monitor's row and box, the programs
   of a command of several parts, direction characters written as boxed escapes, untidy paths written whole, no
   hover on a row's head or a Grep's and a NotebookEdit's file, Open diff with the pointer anywhere on an Edit's row
   and on a declined one, and every call's box edged as a well, in dark, light and high contrast themes, on the
   stand-in claude program (lib/claude-call-rows.js). */
module.exports = {
  order: 4790,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-call-rows').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
