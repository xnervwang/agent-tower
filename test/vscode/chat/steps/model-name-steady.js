// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The model button's label stays the same while Claude Code turns name the model with the [1m] mark of its context
   window, although the program applies it without the mark, on the stand-in claude program
   (lib/model-name-steady.js). */
module.exports = {
  order: 6370,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/model-name-steady').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
