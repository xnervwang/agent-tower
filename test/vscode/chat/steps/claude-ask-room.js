// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The room of a Claude Code question's card over the message box, its questions scrolling in their own box, on the
   stand-in program (lib/claude-ask-room.js). */
module.exports = {
  order: 4400,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-room').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
