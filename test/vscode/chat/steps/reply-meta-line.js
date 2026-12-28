// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A reply's time line under its words, on one line with its Copy and Bookmark, on a Codex, a Claude Code and an
   OpenCode page: wide, narrow and while the reply streams in (lib/reply-meta-line.js). */
module.exports = {
  order: 1820,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/reply-meta-line').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
