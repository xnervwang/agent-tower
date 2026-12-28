// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The buttons that show when you point at your message: none over its words and each on one line, on Claude Code,
   Codex and OpenCode pages in the chat's side bar at 300 and 520 pixels wide, with the list of your messages closed
   and open (lib/own-message-buttons-room.js). */
module.exports = {
  order: 4450,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root }) => require('../lib/own-message-buttons-room').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
