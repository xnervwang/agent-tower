// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Which queued messages Send now, Send all now, Steer and Move up send, and in what order, on an OpenCode, Codex,
   Claude Code and Antigravity page on the stand-ins, read where each stand-in kept what it took
   (lib/queued-send-order.js). */
module.exports = {
  order: 4444,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/queued-send-order').run({ page, call, check, shot, until, sleep, frameWith, root, chatHome: p.agentHome }),
};
