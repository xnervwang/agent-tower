// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The bell of a reply not read yet on a chat tab's icon, nothing after its title, in a dark and a light theme, beside
   the bell the session list draws for it (lib/tab-bell.js). */
module.exports = {
  order: 6972,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep }) => require('../lib/tab-bell').run({ page, call, ext, check, shot, until, sleep }),
};
