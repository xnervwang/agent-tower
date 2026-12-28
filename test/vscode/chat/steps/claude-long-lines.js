// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How a Claude Code page's call rows draw a long line of their change, as the Claude Code panel's new look draws it:
   wrapped whole on a page 393 pixels wide, the rows it wraps onto 2 columns past its indent, an unchanged one on one
   row; cut on a page 346 pixels wide with "… N more characters" after it, Show more and Open diff under the lines, in
   a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-long-lines.js). */
module.exports = {
  order: 3310,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-long-lines').run({ page, call, check, shot, until, folder: p.folder, root }),
};
