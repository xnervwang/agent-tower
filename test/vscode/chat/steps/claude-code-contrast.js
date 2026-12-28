// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The colours of code weighed against the page's ground before they are set, as Claude Code's panel weighs them: on
   a request card, a call row and a reply's code block, in a light, a dark and the two high contrast themes, on the
   stand-in claude program (lib/claude-code-contrast.js). */
module.exports = {
  order: 1980,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-code-contrast').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
