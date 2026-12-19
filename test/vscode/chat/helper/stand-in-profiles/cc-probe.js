// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the probes of test/vscode/chat/lib/cc-probe.js.
   It sends the lifecycle reports the real program sends for each message, as claude-midturn.js does, so that a message
   sent while a turn runs is queued. An interrupt request is passed on to the stoppable turn, which then ends as a turn
   stopped during a call, and the request gets the defaults' answer. A background_tasks request (Run in background) is
   answered as the program answers when it does not move a call to the background (backgrounded: false), so that each
   page says why. */
const turn = require('../stand-in-turns/cc-probe');

function control(request) {
  if (request && request.subtype === 'interrupt') turn.interrupted();
  if (request && request.subtype === 'background_tasks') return { backgrounded: false };
  return undefined;
}

module.exports = { lifecycle: true, control };
