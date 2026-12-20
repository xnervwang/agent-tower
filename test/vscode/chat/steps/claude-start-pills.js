// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's model and mode buttons while the folder's trust is asked and no program has started, and the
   mode button once the program is switched to auto mode (lib/claude-start-pills.js). */
module.exports = {
  order: 6010,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, w, frameWith, root }) => require('../lib/claude-start-pills').run({ page, call, ext, check, shot, until, reload: w.reload, frameWith, root }),
};
