// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex sub-agent with no spawning call, which ran no step, drawn as the shared Agent row (lib/cx-subrow.js). */
module.exports = {
  order: 4700,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-subrow').run({ page, call, check, shot, until, sleep, frameWith }),
};
