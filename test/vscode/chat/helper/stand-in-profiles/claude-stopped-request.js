// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the window test of a call whose request was
   still waiting when the turn was stopped (lib/claude-stopped-request.js): an interrupt request is noted for the turn
   of stand-in-turns/claude-stopped-request.js, which then ends its waiting call as the program ends one stopped before
   it ran, and is answered as the defaults answer it. */
const turn = require('../stand-in-turns/claude-stopped-request');

function control(request) {
  if (request && request.subtype === 'interrupt') turn.interrupted();
  return undefined;
}

module.exports = { control };
