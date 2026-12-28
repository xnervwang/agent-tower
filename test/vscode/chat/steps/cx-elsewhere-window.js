// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation another window of this VS Code has open: its row here, and where there is no /proc/locks the
   Codex engine's place for it from that window's host record (lib/cx-elsewhere-window.js). */
module.exports = {
  order: 5630,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/cx-elsewhere-window').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, openWindow: w.openWindow, folder: p.folder, root }),
};
