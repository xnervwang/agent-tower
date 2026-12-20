// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The space under a Claude Code page's call boxes, before the next row and before a reply's text, and the box edge
   of a declined command in a high contrast theme. On the stand-in claude program (lib/claude-box-foot.js). */
module.exports = {
  order: 5340,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-box-foot').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
