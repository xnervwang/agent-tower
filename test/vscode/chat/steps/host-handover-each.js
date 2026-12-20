// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Two Claude Code conversations, one with a turn running and one idle, as the package under test is installed over a
   build of its own: the idle one goes to the newer host at once, the busy one once its turn and the message queued
   behind it are over, each message read once, and the earlier host then exits (lib/host-handover-each.js). */
module.exports = {
  order: 520,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, vsix, code, env, OUT }) => require('../lib/host-handover-each').run({ check, shot, until, sleep, frameWith, second, root, folder: p.folder, home: p.home, vsix, code, env, out: OUT }),
};
