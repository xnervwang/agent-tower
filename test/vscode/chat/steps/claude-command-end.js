// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where a long command's box and the row under it meet on Claude Code's command card: the command's end 2ch in with
   the box's own ↳ before its rows, its hyphenated words whole; a command of many lines counted by its lines; a chain
   given its rows, as on the Claude Code panel, in a dark, a light and a high contrast theme, on the stand-in claude
   program (lib/claude-command-end.js). */
module.exports = {
  order: 2570,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-end').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
