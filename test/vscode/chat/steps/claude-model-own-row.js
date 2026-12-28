// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The model menu once the program's list no longer has the model the conversation chose: the menu keeps that
   model's row, checked, until another model is chosen, on the stand-in claude program (lib/claude-model-own-row.js). */
module.exports = {
  order: 2700,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-model-own-row').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
