// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's log bar where the system's scroll bars float over the page and where they take room: the
   body's data-standing-bars as a thin bar takes room or not, the system's thin bar in the slider colour without it,
   --sb following the log's lane and the list of files' bar reaching no further in, in a dark theme, on the stand-in
   claude program (lib/claude-floating-bars.js). */
module.exports = {
  order: 4050,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-floating-bars').run({ page, call, check, shot, until, folder: p.folder, root }),
};
