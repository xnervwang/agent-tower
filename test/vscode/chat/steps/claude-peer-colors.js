// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Agent Tower's notices to a supervisor on a Claude Code, a Codex and an OpenCode page, drawn as another
   conversation's message is, with Agent Tower's mark and one line of what happened (lib/tower-notice-look.js). */
/* The colours of other conversations' senders' marks, in turn from a fixed palette, kept after reloads, in a dark and
   a light theme, on the stand-in claude program (lib/claude-peer-colors.js). */
module.exports = {
  order: 5840,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-peer-colors').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
