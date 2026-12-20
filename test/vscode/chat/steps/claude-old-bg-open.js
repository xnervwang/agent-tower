// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Old Claude Code conversations that left a claude --bg session or a detached command behind, opened with the end
   notices set each way, again after a window reload, and a session started while one is open that then ends, on the
   stand-in claude program: opening starts no turn, and an end is told once (lib/claude-old-bg-open.js). */
module.exports = {
  order: 810,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, w, p, root, OUT, corpus }) => require('../lib/claude-old-bg-open').run({ page, call, check, shot, until, sleep, reload: w.reload, folder: p.folder, root, home: p.home, out: OUT, corpus }),
};
