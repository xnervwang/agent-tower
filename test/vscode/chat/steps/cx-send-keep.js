// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The window's side of sending on a Codex page and an OpenCode page in the conversation host: a message queued
   behind a turn is kept when its tab closes and when the window reloads, and is answered once; a save that hangs,
   before or as the tab closes or the window reloads, holds no message back (lib/send-keep.js). A window of its own. */
module.exports = {
  order: 530,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, OUT }) => require('../lib/send-keep').run({ check, shot, until, sleep, frameWith, second, root, home: p.home, folder: p.folder, out: OUT }, 'codex'),
};
