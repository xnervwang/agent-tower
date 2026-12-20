// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The model button's name once a reply came from another model than the one picked: that model, until another is
   picked, on the stand-in claude program (lib/claude-served-label.js). */
module.exports = {
  order: 3160,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-served-label').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
