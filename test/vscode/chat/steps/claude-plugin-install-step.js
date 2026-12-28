// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* /plugin install <plugin>@<marketplace> and /plugin install <plugin> --marketplace <source> typed in the message box
   open the Plugins dialog at that plugin's install step; a source not added asks to trust it, a marketplace not added
   is said so, on the stand-in claude program (lib/claude-plugin-install-step.js). */
module.exports = {
  order: 4348,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-plugin-install-step').run({ page, call, check, shot, until, folder: p.folder, root }),
};
