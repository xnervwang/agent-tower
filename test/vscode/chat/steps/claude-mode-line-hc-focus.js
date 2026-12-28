// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The focus ring of a high contrast theme round a Claude Code page's message box under the auto mode line, as the
   Claude Code panel rings its input under a notice: the part under the line ringed 2px in the focus colour and the
   line keeping its own edge, and no ring with the focus on the line's Learn more, in Default High Contrast and
   Default High Contrast Light, on the stand-in claude program (lib/claude-mode-line-hc-focus.js). */
module.exports = {
  order: 2950,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-mode-line-hc-focus').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
