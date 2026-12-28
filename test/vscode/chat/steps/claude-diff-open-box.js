// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box of a Claude Code page's Edit or Write row opening its change as the Claude Code panel's new look has it do:
   in the tab order with its Enter hint, on a click that is not on a control, a drag or the end of a selection, on
   Enter and Space, the words under its lines no control of their own, its focus ring and a high contrast theme's
   dashed edge, and no focus while its request waits, on the stand-in claude program (lib/claude-diff-open-box.js). */
module.exports = {
  order: 3610,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root }) => require('../lib/claude-diff-open-box').run({ page, call, check, shot, until, frameWith, folder: p.folder, root }),
};
