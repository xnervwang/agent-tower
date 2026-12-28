// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code WebSearch call's row as the Claude Code panel's new look draws it: the count of the pages it found
   folding their list, the sites they are on and the site the search kept off under the head, what a search that
   lists no page gave the model in a box with no OUT label, no input box; in Dark 2026, Default High Contrast and
   Light 2026, on the stand-in claude program (lib/claude-web-search.js). */
module.exports = {
  order: 5910,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-web-search').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
