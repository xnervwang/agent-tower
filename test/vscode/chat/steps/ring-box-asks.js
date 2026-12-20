// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box over the context ring kept off a request waiting for its answer, on a Claude Code, a Codex and an OpenCode
   page, and closed at once as the keyboard's focus moves on (lib/ring-box-asks.js). */
module.exports = {
  order: 4490,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/ring-box-asks').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
