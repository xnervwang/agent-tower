// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box for telling Codex what to do instead on a Codex request's card, on a stand-in whose turns go on after a
   denial as Codex's do: the words go after the denial, steered into the turn that goes on or starting one once the
   denial ended it, and show as the user's message (lib/cx-deny-words.js). */
module.exports = {
  order: 4720,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT }) => require('../lib/cx-deny-words').run({ page, call, check, shot, until, sleep, frameWith, out: OUT }),
};
