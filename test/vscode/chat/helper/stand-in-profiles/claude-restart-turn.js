// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-restart-turn.js: an
   interrupt request (not one that sends a queued message now) is passed on to the turn of
   stand-in-turns/claude-restart-turn.js, which then ends as one the user stopped. Every request is left to the
   defaults, reload_plugins among them, which the stand-in answers with an error, as a session that could not load its
   plugins again. */
const turn = require('../stand-in-turns/claude-restart-turn');

function control(request) {
  if (request && request.subtype === 'interrupt' && !request.send_now) turn.interrupted();
  return undefined;
}

module.exports = { control };
