// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A message queued behind a Codex turn that ends just as the host may hand over to a newer build gets one answer,
   from the host of either build (lib/host-handover-queued.js). */
module.exports = {
  order: 500,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, vsix, code, env, OUT }) => require('../lib/host-handover-queued').run({ check, shot, until, sleep, frameWith, second, root, home: p.home, vsix, code, env, out: OUT }),
};
