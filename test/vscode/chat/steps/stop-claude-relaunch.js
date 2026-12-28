// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A channel changed while the conversation has something to do: a Claude Code turn with a long command, a question
   waiting for its answer, and nothing, on the stand-in claude program (lib/stop-claude-relaunch.js); a Codex command
   left running in a background terminal, and nothing, on the stand-in app-server (lib/stop-codex-relaunch.js). */
module.exports = {
  order: 2880,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root, OUT }) => require('../lib/stop-claude-relaunch').run({ page, call, check, shot, until, sleep, folder: p.folder, root, out: OUT }),
};
