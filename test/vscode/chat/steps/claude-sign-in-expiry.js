// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The warning in the last 3 days before a claude.ai sign-in expires, on top of the message box, its Sign in again,
   which shows the sign-in page, and its × (Dismiss warning), which keeps it away for the rest of the day, on the
   stand-in claude program (lib/claude-sign-in-expiry.js). */
module.exports = {
  order: 4346,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-sign-in-expiry').run({ page, call, check, shot, until, folder: p.folder, root }),
};
