// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Plugins dialog's Restart on a Claude Code page stops a running turn as Stop does and starts a new program,
   is refused while work runs in the background, and its line stays when the dialog is opened again, on the stand-in
   claude program (lib/claude-restart-turn.js). */
module.exports = {
  order: 4370,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-restart-turn').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
