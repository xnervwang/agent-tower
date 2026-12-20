// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Leaving a Claude Code request card that waits: the focus back in the message box once the change's diff tab in
   front closes, what the program is told of a denial, the Interrupted rows' type and dot, and a call stopped while
   its request waited declined once its tab opens again while the conversation host holds it, on the stand-in
   claude program (lib/claude-declined-again.js). */
module.exports = {
  order: 4620,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, root }) => require('../lib/claude-declined-again').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, folder: p.folder, root, home: p.home }),
};
