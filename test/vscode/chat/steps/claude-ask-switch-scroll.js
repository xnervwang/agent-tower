// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where Claude Code's question card over the message box stands once it goes to another long question, as the
   Claude Code panel puts it: back at its top whether a pick, an arrow key, Next question or a header moved it on, a
   picked answer that does not fit there then brought into view, in a dark and a light theme, on the stand-in claude
   program (lib/claude-ask-switch-scroll.js). */
module.exports = {
  order: 3480,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-switch-scroll').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
