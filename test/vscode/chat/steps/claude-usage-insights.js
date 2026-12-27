// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What's contributing to your limits usage? in Account and usage, with the skills, subagents, plugins and MCP servers by
   their share, on the stand-in claude program with a claude.ai account (lib/claude-usage-insights.js). */
module.exports = {
  order: 4585,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-usage-insights').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
