// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The model button under the message box of a Claude Code and an OpenCode page, at rest, under the pointer and with
   its menu open, in a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-model-pill.js). */
module.exports = {
  order: 2030,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-model-pill').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
