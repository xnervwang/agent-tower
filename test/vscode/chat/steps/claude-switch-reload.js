// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The lines across a Claude Code page's log on a switch of model to a model listed by its alias and back to Default,
   which read the same after the window reloads and after the page alone reloads, "Switched to Sonnet 5.5" and not
   "Switched to sonnet", in a dark and a light theme, on the stand-in claude program in the conversation host
   (lib/claude-switch-reload.js). */
module.exports = {
  order: 3380,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-switch-reload').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, home: p.home, folder: p.folder, root }),
};
