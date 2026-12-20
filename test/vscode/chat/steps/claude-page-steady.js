// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code, a Codex and an OpenCode page hold still sideways while a turn runs, streams its reply, shows a status
   line and ends: the log's and the message box's edges stay put and the page never scrolls, on the stand-ins and the
   fake backend (lib/claude-page-steady.js). */
module.exports = {
  order: 6400,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root, OUT }) => require('../lib/claude-page-steady').run({ page, call, check, shot, until, sleep, folder: p.folder, root, out: OUT }),
};
