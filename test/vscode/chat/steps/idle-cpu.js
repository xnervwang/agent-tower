// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How much CPU the conversation host and the extension host take on average over a few minutes while a Codex, a
   Claude Code and an OpenCode page are open and nothing happens; each must stay under a ceiling (lib/idle-cpu.js). */
module.exports = {
  order: 6510,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT, w }) => require('../lib/idle-cpu').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT, reload: w.reload, home: p.home }),
};
