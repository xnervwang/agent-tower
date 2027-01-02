// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The model menu's row that says what the settings of an agent's new conversations fix, on a new conversation's page of
   each agent, and a click on it opening the Settings editor there (lib/new-fixed-row.js). */
module.exports = {
  order: 1915,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/new-fixed-row').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
