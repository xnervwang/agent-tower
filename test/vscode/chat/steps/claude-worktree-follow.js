// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The In worktree bar of a Claude Code conversation that moved into a worktree with EnterWorktree, shown once that
   turn ends and gone after a turn that left it, on the stand-in claude program (lib/claude-worktree-follow.js). */
module.exports = {
  order: 4860,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-worktree-follow').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
