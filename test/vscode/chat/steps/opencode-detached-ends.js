// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On Linux, the notice that a command an OpenCode conversation left detached is no longer running, for the command its
   own shell call started and not for one no call named (lib/opencode-detached-ends.js). */
module.exports = {
  order: 5530,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep }) => require('../lib/opencode-detached-ends').run({ page, call, ext, check, shot, until, sleep }),
};
