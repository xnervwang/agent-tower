// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Esc with the focus on a waiting Claude Code card's answers declines it as Esc in its box does, the row ending in
   Declined and the box's words going to the message box; on a folded card, and for a held key's repeat, it does
   nothing; in a dark and a light theme and opened again from the transcript, on the stand-in claude program
   (lib/claude-card-escape.js). */
module.exports = {
  order: 3770,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-escape').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, home: p.home }),
};
