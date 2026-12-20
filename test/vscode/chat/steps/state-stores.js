// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where each key of the extension's state is kept (lib/state-stores.js), after the steps before have used the window. */
module.exports = {
  order: 1360,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ check, shot, call, ext, p }) => require('../lib/state-stores').run({ check, shot, call, ext, home: p.home }),
};
