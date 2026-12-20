// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Messages sent while another process added to a Claude Code conversation's transcript, its program having a prompt
   of its session scheduled: a new program answers them, Switch now ends the old program's turn, a message waits
   while the conversation is open in Claude Code's panel and is still there after its tab opens again and after a
   reload, and a hanging save does not hold a message back (lib/claude-stale-send.js). */
module.exports = {
  order: 1710,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, root }) => require('../lib/claude-stale-send').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, home: p.home, folder: p.folder, root }),
};
