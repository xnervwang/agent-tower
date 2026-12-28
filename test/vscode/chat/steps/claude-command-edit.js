// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A command the user changes on Claude Code's command card before allowing it: a text box ringed with the focus, a
   digit, Enter and Esc its own, the second answer gone while its rule does not cover the changed command, Yes running it as
   changed and the row saying so; the row under a long command putting the caret at its end; a command with a hidden
   character that cannot be changed, as on the Claude Code panel, in a dark, a light and a high contrast theme, on
   the stand-in claude program (lib/claude-command-edit.js). */
module.exports = {
  order: 3250,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-edit').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
