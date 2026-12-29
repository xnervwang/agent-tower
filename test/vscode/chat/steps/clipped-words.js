// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long worktree name and a long working word of the settings' on a Claude Code and an OpenCode page, shown whole as
   the Claude Code panel shows them (lib/clipped-words.js). */
module.exports = {
  order: 4442,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/clipped-words').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
