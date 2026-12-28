// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The edge of a Claude Code page's line about a folder it does not trust follows the message box's permission mode,
   at rest and with the focus in the box, in a dark, a light and both high contrast themes, on the stand-in claude
   program (lib/claude-trust-line-mode.js). */
module.exports = {
  order: 3810,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, w, p, root }) => require('../lib/claude-trust-line-mode').run({ page, call, ext, check, shot, until, reload: w.reload, folder: p.folder, root }),
};
