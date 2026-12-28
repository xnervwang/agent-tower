// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How long a key typed into the message box takes to show on a Codex, a Claude Code and an OpenCode page, with a
   short draft, a long one, and the host posting the page lists and plans meanwhile; each must stay under a ceiling
   (lib/typing-lag.js). */
module.exports = {
  order: 6490,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/typing-lag').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
