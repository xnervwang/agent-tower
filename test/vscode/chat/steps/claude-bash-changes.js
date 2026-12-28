// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A file a Bash call changed in a git repository, in Bypass permissions, among the changes Review changes counts and
   opens (lib/claude-bash-changes.js). */
module.exports = {
  order: 6321,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-bash-changes').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
