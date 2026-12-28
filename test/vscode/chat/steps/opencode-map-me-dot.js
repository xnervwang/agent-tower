// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode conversation's own row in its Agent map takes its tab's dot: ringed while only a command it left in
   the background runs, red while its subagent's request waits on you (lib/opencode-map-me-dot.js). */
module.exports = {
  order: 5510,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until }) => require('../lib/opencode-map-me-dot').run({ page, call, ext, check, shot, until }),
};
