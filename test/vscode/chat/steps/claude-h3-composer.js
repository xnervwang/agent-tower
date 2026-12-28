// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's command menu and Slash commands dialog without the program's built-in "__" commands, Up in
   the empty box with the caret at the end of the message brought back, and Ctrl+N in the side bar's page starting a
   new conversation there while a chat tab's opens a tab, on the stand-in claude program (lib/claude-h3-composer.js). */
module.exports = {
  order: 4240,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, p, root }) => require('../lib/claude-h3-composer').run({ page, call, ext, check, shot, until, folder: p.folder, root }),
};
