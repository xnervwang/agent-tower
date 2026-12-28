// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The room Copy and Bookmark keep under a Claude Code reply that is not the last one, as the Claude Code panel's new
   look keeps it: your next message's box 37px under the words of the reply before it, the line saying the model
   switched 22px under them, the last reply's room as before, and the pointer, the focus and a bookmark showing them
   without moving anything, in a dark and a light theme, on the stand-in claude program (lib/claude-reply-room.js). */
module.exports = {
  order: 3710,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-reply-room').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
