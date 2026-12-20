// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Installing the package under test over a release whose host has work going (lib/host-mix.js). */
module.exports = {
  order: 470,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, vsix, code, env, OUT }) => require('../lib/host-mix').run({ check, shot, until, sleep, frameWith, second, root, folder: p.folder, home: p.home, vsix, code, env, out: OUT }),
};
