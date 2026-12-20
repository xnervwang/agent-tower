// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The mode button under a Claude Code page's message box: its icon 5px in and its label 4px after the icon, Plan
   taking the width of "Auto", Bypass permissions' words in the error label with a struck-through shield and the send
   button in the mode's colour, and the model's effort 4px after its name. In three themes, on the stand-in claude
   program (lib/claude-mode-pill.js). */
module.exports = {
  order: 5310,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-mode-pill').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
