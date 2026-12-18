// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-midturn-messages.js:
   the lifecycle reports the real program gives for each message it is sent, so that a message sent while a turn runs
   waits as queued until the turn takes it up. */
module.exports = { lifecycle: true };
