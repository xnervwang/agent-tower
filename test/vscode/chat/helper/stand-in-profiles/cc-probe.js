// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the probes of test/vscode/chat/lib/cc-probe.js:
   the lifecycle reports the real program gives for each message it is sent, as claude-midturn.js gives them, so that a
   message sent while a turn runs waits as queued; and an interrupt request is noted for the stoppable turn of
   stand-in-turns/cc-probe.js, which then ends as a turn stopped during a call, and is answered as the defaults answer
   it. */
const turn = require('../stand-in-turns/cc-probe');

function control(request) {
  if (request && request.subtype === 'interrupt') turn.interrupted();
  return undefined;
}

module.exports = { lifecycle: true, control };
