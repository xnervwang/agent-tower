// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The chat sidebar's + on the empty sidebar's own page for a new conversation, with Codex and with Claude Code, and
   on its home page with OpenCode (lib/side-plus.js). */
module.exports = {
  order: 4910,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root, OUT }) => require('../lib/side-plus').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root, out: OUT }),
};
