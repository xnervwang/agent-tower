// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode page's own /bookmarks, /mention, /effort and /help, as a Claude Code page has them, on the fake backend
   (lib/opencode-page-commands.js). */
module.exports = {
  order: 4120,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep }) => require('../lib/opencode-page-commands').run({ page, call, check, shot, until, sleep }),
};
