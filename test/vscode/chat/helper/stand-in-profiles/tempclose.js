// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for lib/temp-close.js: an interrupt request ends the
   running turn of stand-in-turns/tempclose-slow.js, or the turn stand-in-turns/tempclose-wake.js began on its own, as
   a stopped turn, and the stand-in then answers the request as it does by default. */
const slow = require('../stand-in-turns/tempclose-slow');
const wake = require('../stand-in-turns/tempclose-wake');

function control(request) {
  if (request && request.subtype === 'interrupt') { slow.interrupted(); wake.interrupted(); }
  return undefined;
}

module.exports = { control };
