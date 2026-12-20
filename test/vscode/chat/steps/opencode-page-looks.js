// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Parts an OpenCode page draws as a Claude Code page does: the box over the context ring naming a long model in
   full, a long output's fold once pressed, with Show less, and a compaction that draws no line while it runs and a
   line between waves once done (lib/opencode-page-looks.js). */
module.exports = {
  order: 2300,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith }) => require('../lib/opencode-page-looks').run({ page, call, check, shot, until, frameWith }),
};
