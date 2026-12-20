// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The conversation host killed while Claude Code conversations have work going, with no hand-over: the next host takes
   each program on from the checkpoint its conversation kept as it ran, and each turn ends there with nothing on its
   page twice and nothing missing (lib/claude-crash-resume.js). */
module.exports = {
  order: 1725,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, OUT }) => require('../lib/claude-crash-resume').run({ check, shot, until, sleep, frameWith, second,
    root, folder: p.folder, home: p.home, out: OUT }),
};
