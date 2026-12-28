// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The model button's name for the Claude Code program's Default, picked or run with no model picked: the model it
   resolves to, on the stand-in claude program (lib/claude-default-label.js). */
module.exports = {
  order: 2110,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-default-label').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
