// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The list of Rewind to before… of a long Claude Code and OpenCode conversation offers Show older messages, lists the
   messages of the turns held behind it and rewinds to one of them (lib/rewind-older.js). */
module.exports = {
  order: 1476,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT, p }) => require('../lib/rewind-older').run({ page, call, check, shot, until, sleep, frameWith, out: OUT, folder: p.folder }),
};
