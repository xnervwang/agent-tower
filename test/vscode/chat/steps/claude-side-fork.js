// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* /fork on a Claude Code page in the side bar: the copy shows there in place of the original, with what a /rename
   printed after the reply, no figures of the original's under the reply it copied, and the original's time on its
   first message, on the stand-in claude program (lib/claude-side-fork.js). */
module.exports = {
  order: 4950,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, p, root }) => require('../lib/claude-side-fork').run({ page, call, ext, check, shot, until, folder: p.folder, root }),
};
