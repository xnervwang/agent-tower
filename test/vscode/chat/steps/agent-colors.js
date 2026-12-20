// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Each agent's page in its own colours, Claude's orange, the icon's green and its blue: your message's bar and fill,
   the message box's edge, the send and stop buttons, the context ring and the other marks, in a dark, a light and the
   high contrast themes (lib/agent-colors.js). */
module.exports = {
  order: 1910,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root, OUT }) => require('../lib/agent-colors').run({ page, call, check, shot, until, sleep, folder: p.folder, root, out: OUT }),
};
