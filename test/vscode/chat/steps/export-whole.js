// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long conversation's Export session has every turn of it, the first one too, though its page keeps only its latest
   rows: a Claude Code conversation, written by the extension when its program does not export and by the program when
   it does, and an OpenCode one (lib/export-whole.js). */
module.exports = {
  order: 1145,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/export-whole').run({ page, call, check, shot, until, sleep, folder: p.folder, root, home: p.home, chatHome: p.agentHome }),
};
