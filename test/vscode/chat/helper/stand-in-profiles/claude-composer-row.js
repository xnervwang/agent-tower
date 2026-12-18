// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-composer-row.js: the
   models and settings of claude-look-sizes.js, and the lifecycle reports the real program gives for each message it is
   sent, so that the engine can take back or send now a message sent while a turn runs. */
const LOOK = require('./claude-look-sizes');

module.exports = { control: LOOK.control, lifecycle: true };
