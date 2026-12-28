// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The rail of Claude Code and OpenCode pages 300 to 400 pixels wide in the chat's side bar while the list of your
   messages is open: it is drawn and covers no word of your message, a reply, a shell call's row or a block of code
   brought level with it. With the list closed, the log's column is as it was and the rail is not drawn
   (lib/rail-list-narrow.js). */
module.exports = {
  order: 4460,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/rail-list-narrow').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
