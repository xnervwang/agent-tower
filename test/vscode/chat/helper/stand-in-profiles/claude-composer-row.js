// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-composer-row.js: the
   models and settings of claude-look-sizes.js, and a program that says what becomes of each message it is sent
   (lifecycle), as the program does, so that a message sent while a turn runs is one the engine can take back or send
   now. */
const LOOK = require('./claude-look-sizes');

module.exports = { control: LOOK.control, lifecycle: true };
