// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's scheduled prompts: boxes headed by what fired them, their words read back from the
   transcript while the conversation runs, a long one folded under Show more, one with no words drawn as a single
   line, no Fork or rewind under the pointer, /rewind's list without them, and the same drawn again from the
   transcript, on the stand-in claude program (lib/claude-fired-box.js). */
module.exports = {
  order: 5830,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-fired-box').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
