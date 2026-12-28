// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Your message as the Claude Code panel's new look draws it: its box, a long one folded and opened, the code in it,
   Fork or rewind on pointing at it and the pinned copy's room, in a dark and a light theme, on the stand-in claude
   program (lib/claude-own-message.js). */
module.exports = {
  order: 4420,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-own-message').run({ page, call, check, shot, until, folder: p.folder, root }),
};
