// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's menus and dialogs in the secondary side bar, sized as in the panel's new look: the / list and
   the model menu take a share of the view the page measures, the @ list's rows reach up to its bar while it
   scrolls, Context usage's categories are coloured by their ids, and Status's label column and MCP servers' Add
   server and link are checked on a narrow page and in high contrast. On the stand-in claude program
   (lib/claude-popup-fit.js). */
module.exports = {
  order: 5410,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-popup-fit').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
