// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An Antigravity conversation's command menu: the / button only once agy lists commands, the panel's sections, its own
   words for Export session and Instructions, the page's /help dialog and agy's command put in the box, on the stand-in
   agy (lib/antigravity-commands.js). */
module.exports = {
  order: 6920,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, root }) => require('../lib/antigravity-commands').run({ page, call, check, shot, until, sleep, root }),
};
