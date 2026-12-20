// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode page's Export session, which opens as a Claude Code page's does: its dialog, Copy to clipboard with
   the whole conversation as OpenCode's own export writes it, Save to file, and /export <name>, on the fake backend
   (lib/opencode-export.js). */
module.exports = {
  order: 4100,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p }) => require('../lib/opencode-export').run({ page, call, check, shot, until, sleep, folder: p.folder }),
};
