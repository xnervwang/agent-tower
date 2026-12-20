// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The conversation host killed while a Claude Code turn runs, with no hand-over: another host takes the program on
   from the checkpoint the conversation kept as it ran, and the turn ends there with nothing on the page twice and
   nothing missing (lib/claude-crash-resume.js). */
module.exports = {
  order: 1725,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, p, OUT }) => require('../lib/claude-crash-resume').run({ check, shot, until, sleep, frameWith,
    window: (settings) => ({ open: () => second(settings, 'crash-resume') }), home: p.home, out: OUT }),
};
