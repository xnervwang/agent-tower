// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The web address in a turn's error is a link on an OpenCode, a Claude Code and a Codex page, on the stand-in programs
   (lib/error-links.js). */
module.exports = {
  order: 4380,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/error-links').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
