// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the window test's Run in background on a call's
   card (lib/t2-cards-bg.js): the first background_tasks request is left to the defaults, which answer it with an
   error as the program answers one it could not carry out; each one after it is answered as the program answers for a
   call it no longer runs in the foreground (backgrounded: false). */
let asked = 0;

function control(request) {
  if (!request || request.subtype !== 'background_tasks') return undefined;
  asked += 1;
  return asked === 1 ? undefined : { backgrounded: false };
}

module.exports = { control };
