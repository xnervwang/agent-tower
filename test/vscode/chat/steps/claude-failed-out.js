// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a failed command printed, line by line on a Claude Code page about 742 pixels wide, as the new look draws
   it: its errors in the panel's error ink, a PowerShell record's message among them, the lines of a long output
   held to six, four, two or eight rows, Show more under them and every line whole after it, in a dark, a light
   and a high contrast theme, where the box is edged in the error ink, on the stand-in claude program; then an
   OpenCode page drawn the same, and a Codex page keeping its own box (lib/claude-failed-out.js). */
module.exports = {
  order: 4930,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-failed-out').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
