// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Agent Files view in its own activity bar container, in a window of its own on a home made with a few agents'
   skills, rules and a plugin (lib/agent-files.js). */
module.exports = {
  order: 6977,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root, OUT }) => require('../lib/agent-files').run({ check, shot, until, sleep, ownWindow, root, OUT }),
};
