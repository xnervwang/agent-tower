// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Your message pinned over the top of the log and a long one folded, on a Claude Code, an OpenCode and a Codex
   page: the pin placed again when a theme lays the rows out again, anything brought into view landing clear of it,
   nothing showing past its round corners, and words past a fold brought into view opening the message
   (lib/pin-and-fold.js). */
module.exports = {
  order: 4470,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/pin-and-fold').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
