// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The history list over the chat side bar's page with rows that have several marks at once, at the side bar's
   narrowest, a middle and a wide width: the icons at the rows' end stand in columns, nothing overlaps or reaches past
   its row, each row keeps its time or Needs input, and an icon goes, whole, only when there is no room for it
   (lib/history-row-layout.js). */
module.exports = {
  order: 1452,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep }) => require('../lib/history-row-layout').run({ page, call, check, shot, until, sleep }),
};
