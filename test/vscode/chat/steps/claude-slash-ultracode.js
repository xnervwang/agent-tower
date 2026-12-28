// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Ultracode's switch in a Claude Code page's command menu: on, its track in Ultracode's colour with the fill's edge
   inside it, as in the model popup; off, as every switch that is off; in a dark, a light and a high contrast theme,
   on the stand-in claude program (lib/claude-slash-ultracode.js). */
module.exports = {
  order: 3220,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-slash-ultracode').run({ page, call, check, shot, until, folder: p.folder, root }),
};
