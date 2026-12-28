// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation's code blocks, whose copy buttons copy the code with no line break at its end, Persistent mode
   from "/persist" with a model that takes the persistent effort, and "/goal" with no words standing for Persistent
   mode then, the message sent after it going as the task, on the stand-in app-server (lib/cx-judge.js). */
module.exports = {
  order: 5610,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-judge').run({ page, call, check, shot, until, sleep, frameWith }),
};
