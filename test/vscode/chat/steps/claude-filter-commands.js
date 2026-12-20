// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The command menu the / button opens on a Claude Code page: a Filter commands… field at its top that has the
   keyboard and filters the list, the box left as it was and the button drawn pressed, in a dark, a light and a high
   contrast theme, with its keys, on the stand-in claude program (lib/claude-filter-commands.js). */
module.exports = {
  order: 5010,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-filter-commands').run({ page, call, check, shot, until, folder: p.folder, root }),
};
