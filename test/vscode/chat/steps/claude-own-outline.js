// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The list of your messages on a Claude Code page, which holds only the messages typed while the conversation runs
   and once it is drawn again from its transcript, and the line drawn for a scheduled prompt the program fired
   without its words, on the stand-in claude program (lib/claude-own-outline.js). */
module.exports = {
  order: 5820,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-own-outline').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
