// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The conversation host stopped (SIGSTOP) while a Claude Code conversation's turn runs, and the window reloaded: the next
   host opens no second program of it and the tab says which earlier process has it; that host, once it goes on, hands
   the conversation over and exits; the next one, stopped in its turn, is ended from the tab's button once its dialog is
   confirmed, and the conversation is taken over with the same program (lib/host-hung.js). Not on Windows. */
module.exports = {
  order: 1727,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, OUT }) => require('../lib/host-hung').run({ check, shot, until, sleep, frameWith, second,
    root, folder: p.folder, home: p.home, out: OUT }),
};
