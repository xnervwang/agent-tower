// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Codex conversations with a turn running, with an approval and a question waiting, with a message queued, and
   idle, while the host restarts, hands over to a newer build and is killed: each time, the app-server goes on under
   the next host, the work finishes there, and each reply comes once (lib/host-handover-codex.js). */
module.exports = {
  order: 510,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, vsix, code, env, OUT }) => require('../lib/host-handover-codex').run({ check, shot, until, sleep, frameWith, second, root, home: p.home, vsix, code, env, out: OUT }),
};
