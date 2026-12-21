// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An Antigravity supervisor passing a message with steward-relay.py, which the conversation host carries out, in a
   window of its own whose Antigravity channel, in its user settings, runs the stand-in agy with a home folder apart
   from the host's (lib/antigravity-relay.js). */
module.exports = {
  order: 6965,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root, OUT }) => require('../lib/antigravity-relay').run({ check, shot, until, sleep, ownWindow, root, OUT }),
};
