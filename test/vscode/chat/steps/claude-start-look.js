// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The line on a new Claude Code conversation's empty page in the quiet ink, the box over the ring wrapping like the
   panel's with its second line's ink, and the sign-in page's heading drawn as Claude Code's wordmark. In Dark
   Modern, Light Modern and Default High Contrast, on the stand-in claude program (lib/claude-start-look.js). */
module.exports = {
  order: 5300,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-start-look').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
