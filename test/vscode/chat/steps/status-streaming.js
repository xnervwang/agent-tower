// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The item at the right of the status bar for agentTower.chat.replyStreaming: it says how replies are drawn, a click
   lists the three ways with the one in effect marked, the one clicked goes to the user settings, and a reply
   streaming on an OpenCode page is drawn that way from its next piece on (lib/status-streaming.js). */
module.exports = {
  order: 3727,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/status-streaming').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
