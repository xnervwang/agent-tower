// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The timing of the keys typed into the message box: Show Typing Delay with no page open and on Codex, Claude Code
   and OpenCode pages, a key slowed on purpose and written to the extension's log, and agentTower.chat.typingDelay
   and agentTower.chat.typingDelayLogAbove (lib/key-times.js). */
const path = require('path');
module.exports = {
  order: 4550,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT, ID }) => require('../lib/key-times').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT, logs: path.join(p.user, 'logs'), id: ID }),
};
