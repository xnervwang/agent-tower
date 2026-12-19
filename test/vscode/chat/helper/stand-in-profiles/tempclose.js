// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for lib/temp-close.js: an interrupt request ends the
   running turn of stand-in-turns/tempclose-slow.js as a stopped turn, and the stand-in then answers it as it does by
   default. */
const turn = require('../stand-in-turns/tempclose-slow');

function control(request) {
  if (request && request.subtype === 'interrupt') turn.interrupted();
  return undefined;
}

module.exports = { control };
