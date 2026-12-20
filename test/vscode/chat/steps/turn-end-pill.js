// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* As a turn that leaves a command running ends, the agent map's pill keeps its words on every frame, on each agent's
   page in a dark and a light theme (lib/turn-end-pill.js). */
module.exports = {
  order: 6470,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/turn-end-pill').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
