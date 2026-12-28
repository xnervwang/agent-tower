// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The ground of a Claude Code or OpenCode page whose theme has its editor or side bar background on the other side
   of its kind, as the Claude Code panel's new look draws its page then, in Dark 2026, Light 2026 and the two high
   contrast themes as they are and with backgrounds set on them, a Codex page with none (lib/page-ground.js). */
module.exports = {
  order: 2630,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/page-ground').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
