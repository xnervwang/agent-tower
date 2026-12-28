// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The day's Agent Tower tip on every agent's empty page and on the chat sidebar's home page (lib/tower-tips.js). */
module.exports = {
  order: 6052,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/tower-tips').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
