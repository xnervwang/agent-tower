// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A command's long output folded back by Show less once shown, on a Claude Code, an OpenCode and a Codex page, and
   Copy output clear of the Codex box's scroll bar (lib/out-fold-back.js). */
module.exports = {
  order: 4730,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/out-fold-back').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
