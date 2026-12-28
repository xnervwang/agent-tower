// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Cmd+Esc to the editor and back with Claude Code's own panel open beside Agent Tower's pages: each press back goes
   to the chat page it came from (lib/claude-esc-official.js). */
module.exports = {
  order: 6640,
  needs: [],
  runs: ['fake'],
  run: ({ ccT, p }) => require('../lib/claude-esc-official').run({ ...ccT, user: p.user }),
};
