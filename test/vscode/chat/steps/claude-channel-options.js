// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The channel button of a Claude Code conversation left open while agentTower.chat.claude.channels changes: it comes
   up, lists the channels now set on the one the conversation runs on, and goes with one channel left, whose program
   the next message starts, on the stand-in claude program (lib/claude-channel-options.js). */
module.exports = {
  order: 2990,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-channel-options').run({ page, call, check, shot, until, folder: p.folder, root }),
};
