// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the window step lib/claude-ask-escape.js: an
   interrupt request is noted by the turn the stand-in plays (stand-in-turns/claude-ask-escape.js), and is otherwise
   answered as the stand-in answers it by default. */
const ask = require('../stand-in-turns/claude-ask-escape');

function control(request) {
  if (request && request.subtype === 'interrupt') ask.interrupted();
  return undefined;
}

module.exports = { control };
