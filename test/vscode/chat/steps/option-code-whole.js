// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An option written as inline code in a reply's table, `--month`, kept on one line on each agent's page in a narrow
   reply, as the Claude Code panel keeps it (lib/option-code-whole.js). */
module.exports = {
  order: 1930,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/option-code-whole').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
