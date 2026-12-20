// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The tooltips the page draws for anything with a title, styled as in the Claude Code panel's new look: on the
   buttons under the message box, Copy code, a Monitor's name, a request card's fold button and place, the effort
   slider, and Send on an OpenCode page. On the stand-in claude program (lib/claude-page-tip.js). */
module.exports = {
  order: 5440,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-page-tip').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
