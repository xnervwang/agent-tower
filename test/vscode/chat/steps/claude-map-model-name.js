// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The model the Agent map's card of a Claude Code conversation names after "Main agent": the name the model button
   gives it, the model the Default resolves to once Default is picked, in a dark and a light theme, on the stand-in
   claude program (lib/claude-map-model-name.js). */
module.exports = {
  order: 2460,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-map-model-name').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
