// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* /review with agentTower.chat.codex.reviewDelivery at 'detached' on a Codex page: the review's conversation opens
   in a tab of its own, and the row left where /review was typed brings it to the front (lib/cx-reviewopen.js). */
module.exports = {
  order: 4680,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-reviewopen').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder }),
};
