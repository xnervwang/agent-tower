// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Jump to bottom button and the rail of a Claude Code, a Codex and an OpenCode page against the rows, the requests
   and the bars they float over: hidden at the log's end and with no room under the log's top, clear of a request held
   above the message box, of the plan bar and of Find in session, and the rail off the message box in a short window
   (lib/float-cover.js). */
module.exports = {
  order: 1925,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/float-cover').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
