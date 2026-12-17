// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for lib/claude-reply-body.js: an interrupt request
   lets the waiting turn of stand-in-turns/claude-reply-body.js end as a stopped one, and is answered as the defaults
   answer it. */
const turn = require('../stand-in-turns/claude-reply-body');

function control(request) {
  if (request && request.subtype === 'interrupt') turn.interrupted();
  return undefined;
}

module.exports = { control };
