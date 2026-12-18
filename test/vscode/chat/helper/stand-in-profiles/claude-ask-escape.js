// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the window step lib/claude-ask-escape.js: an
   interrupt request is noted by the turn it plays (stand-in-turns/claude-ask-escape.js), and is answered as the
   defaults answer it. */
const ask = require('../stand-in-turns/claude-ask-escape');

function control(request) {
  if (request && request.subtype === 'interrupt') ask.interrupted();
  return undefined;
}

module.exports = { control };
