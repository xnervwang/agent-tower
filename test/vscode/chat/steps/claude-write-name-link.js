// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The file a Write's or an Edit's row names while its request waits: a link from the start, in the colour of links,
   also for a file not written yet, which a click says cannot be found; in a dark, a light and a high contrast theme,
   on the stand-in claude program (lib/claude-write-name-link.js). */
module.exports = {
  order: 3210,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-write-name-link').run({ page, call, check, shot, until, folder: p.folder, root }),
};
