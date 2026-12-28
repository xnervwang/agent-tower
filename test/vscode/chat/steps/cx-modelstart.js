// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A new Codex conversation's model pill for a model Codex does not list, its effort, and its first message held back
   while Codex has not answered the reads of the folder's settings; and the model button on the chat sidebar's home
   page for such a model (lib/cx-modelstart.js). */
module.exports = {
  order: 5230,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-modelstart').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
