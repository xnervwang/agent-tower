// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Installing the package under test over an older release whose host has work going, with only a reload of the
   window: no turn is cut off, and the host hands over to the new build (lib/host-handover.js). */
module.exports = {
  order: 480,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, vsix, code, env, OUT }) => require('../lib/host-handover').run({ check, shot, until, sleep, frameWith, second, root, folder: p.folder, home: p.home, vsix, code, env, out: OUT }),
};
