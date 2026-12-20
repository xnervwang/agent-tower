// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's question about a folder it does not trust on the side bar's empty Claude Code page, asked once the
   page is up, and the line docked on top of the message box after Cancel, in a dark, a light and a high contrast
   theme, on the stand-in claude program (lib/claude-trust-line.js). */
module.exports = {
  order: 2480,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-trust-line').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
