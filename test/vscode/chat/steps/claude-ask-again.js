// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code question that waits while its tab is closed or the window reloads: with no conversation host, offered
   again as a card that sends its answers as a new message; with the host, the working line's time once it is answered
   (lib/claude-ask-again.js). */
module.exports = {
  order: 4673,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, root }) => require('../lib/claude-ask-again').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, folder: p.folder, root }),
};
