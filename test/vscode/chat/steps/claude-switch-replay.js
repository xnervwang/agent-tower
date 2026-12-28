// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The lines across a Claude Code page's log on a switch of model, drawn again from the conversation's transcript
   after a window reload with the conversation run in the window: "Switched to Sonnet 5.5" and "Switched to Opus
   5.5" between the turns, as before the reload, and no grey "Set model to ..." row, in a dark and a light theme, on
   the stand-in claude program (lib/claude-switch-replay.js). */
module.exports = {
  order: 3600,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, w, p, root }) => require('../lib/claude-switch-replay').run({ page, call, ext, check, shot, until, reload: w.reload, home: p.home, folder: p.folder, root }),
};
