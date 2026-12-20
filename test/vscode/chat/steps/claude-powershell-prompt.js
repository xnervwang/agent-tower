// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The prompt before a command on Claude Code's request card, ">" for a PowerShell command and "$" for a bash one, as
   the Claude Code panel draws it, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-powershell-prompt.js). */
module.exports = {
  order: 2490,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-powershell-prompt').run({ page, call, check, shot, until, folder: p.folder, root }),
};
