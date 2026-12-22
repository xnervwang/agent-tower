// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's work plan plugin across the update from the release whose hooks ran Python to the package under test,
   in a window of its own: a conversation that started before the update keeps running its hooks, one that starts after
   runs them through the Node launcher, and once the first has ended the next activation removes the Python files
   (lib/claude-node-upgrade.js). */
module.exports = {
  order: 6980,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root, OUT }) => require('../lib/claude-node-upgrade').run({ check, shot, until, sleep, ownWindow, root, OUT }),
};
