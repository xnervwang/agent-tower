// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What stands at the message box or right above it on a Claude Code and an OpenCode page once the page is sent its
   whole view again: the request answered, gone or still waiting, or another conversation's request, and the page
   reloaded while the stand-in claude program's requests wait (lib/dock-reset.js). */
module.exports = {
  order: 6300,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/dock-reset').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
