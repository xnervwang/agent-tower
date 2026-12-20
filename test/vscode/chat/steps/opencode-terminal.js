// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Open in Terminal on OpenCode and Codex pages: it opens a new session of the program the settings name in a
   terminal (lib/agent-terminal-open.js). */
module.exports = {
  order: 970,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, OUT }) => require('../lib/agent-terminal-open').runOpenCode({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, out: OUT }),
};
