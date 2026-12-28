// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What each chat page does with drags of files, noted for a comparison with the official panels: a new conversation of
   each agent in an editor tab, and the side bar's pages (lib/dragdrop-probe.js). It runs only when
   AGENT_TOWER_CHAT_UI_STEPS names it. */
module.exports = {
  order: 6990,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ page, call, ext, check, shot, until, sleep, p, root, OUT }) => require('../lib/dragdrop-probe').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root, out: OUT }),
};
