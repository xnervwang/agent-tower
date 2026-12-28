// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How an OpenCode page draws each kind of item: your messages and their cards, calls of every kind, requests,
   questions, errors, quiet turns, compactions and the model in the figures, live and opened again (lib/opencode-items.js). */
module.exports = {
  order: 5550,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep }) => require('../lib/opencode-items').run({ page, call, check, shot, until, sleep }),
};
