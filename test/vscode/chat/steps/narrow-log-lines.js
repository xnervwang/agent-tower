// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A narrow chat's log on a Codex, a Claude Code and an OpenCode page: a notice and a thinking row stay inside its column. */
module.exports = {
  order: 1810,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/narrow-log-lines').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
