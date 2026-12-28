// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex page hides a quiet reply ("-", [[quiet]], [[quiet]] after a command) with its figures and the command's
   row, as the other pages do; a sub-agent's card on the agent map has a hover text that says the time its second
   line says as that line ticks, on a Codex, a Claude Code and an OpenCode page (lib/cx-mapquiet.js). */
module.exports = {
  order: 5490,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root }) => require('../lib/cx-mapquiet').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
