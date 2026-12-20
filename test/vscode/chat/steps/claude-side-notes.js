// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a Claude Code conversation's program shows outside its turns: its sign-in command's box, the usage warning
   and the Account and usage dialog that follows it, the band naming the model that answers after a refusal, with
   the answer that was taken back removed, and the notices that raise a VS Code notification, on the stand-in claude
   program (lib/claude-side-notes.js). */
module.exports = {
  order: 4330,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-side-notes').run({ page, call, check, shot, until, folder: p.folder, root }),
};
