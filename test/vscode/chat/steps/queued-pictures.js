// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A message sent with a pasted picture while a turn runs: its queued row draws the picture as the message it becomes
   shows it, on a Claude Code, an OpenCode and a Codex page (Codex's small before its words), after its tab is closed
   and opened again and after a reload, until the agent takes it up with the picture (lib/queued-pictures.js). A
   window of its own each, its conversations in the conversation host. */
module.exports = {
  order: 550,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, OUT }) => require('../lib/queued-pictures').run({ check, shot, until, sleep, frameWith, second, root, home: p.home, folder: p.folder, out: OUT }, 'claude'),
};
