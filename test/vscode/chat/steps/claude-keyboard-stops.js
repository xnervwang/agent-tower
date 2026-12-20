// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where Tab stops and where the focus stays on a Claude Code page, as on the Claude Code panel: on the empty page no
   stop on the log or on the send button with nothing to send, the log a stop once there is a reply, Learn more on
   the auto mode line keeping the focus once pressed, and Add server in the MCP servers dialog opening its form with
   the focus in the Name box, on the stand-in claude program (lib/claude-keyboard-stops.js). */
module.exports = {
  order: 6100,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-keyboard-stops').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
