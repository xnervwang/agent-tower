// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where the request waiting for its answer, the queued messages, the plan bar and the message box stand on the Claude
   Code, Codex, OpenCode and Antigravity pages as the log scrolls, takes in new rows and is narrowed: the request stays
   put and nothing that ends the log shows under it (lib/bottom-stack.js). */
module.exports = {
  order: 1926,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/bottom-stack').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
