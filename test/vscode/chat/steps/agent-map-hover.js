// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The agent map view stays still under the pointer: across the picture's cards, chips, lines and counts, the tables'
   cells and buttons and the view's own buttons, each with its tip shown, no node goes in or out of the view but inside
   the element under the pointer and the tip, and nothing moves (lib/agent-map-hover.js). */
module.exports = {
  order: 5496,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/agent-map-hover').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
