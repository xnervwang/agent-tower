// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* What the pill under the message box opens on a Claude Code, a Codex, an OpenCode and an Antigravity page, case by
   case: the agent map view with its three columns, Graph and Table, Dependencies and Back to conversation, as on the
   Claude Code page, whose /tasks and /workflows alone open the map's dialog (lib/agent-map-pages.js). */
module.exports = {
  order: 5497,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/agent-map-pages').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
