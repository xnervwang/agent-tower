// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A copy of words holding no-break spaces on a Claude Code page takes plain spaces (lib/claude-copy-nbsp.js). */
module.exports = {
  order: 5680,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-copy-nbsp').run({ page, call, check, shot, until, folder: p.folder, root }),
};
