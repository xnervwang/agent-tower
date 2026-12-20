// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The colour of the page's thin lines, the line under the header and the message box's edge, from the panel's text
   colour as the Claude Code panel's new look works its own out, in a dark theme as it is, in a dark and a light one
   whose text colour is a middling grey and in two high contrast themes, on the stand-in claude program
   (lib/claude-hairline.js). */
module.exports = {
  order: 2760,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-hairline').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
