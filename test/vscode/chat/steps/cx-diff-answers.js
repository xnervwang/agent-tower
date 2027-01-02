// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The title bar of a Codex request's diff, in the words of its card: Allow Once, Allow All Edits and Deny
   (lib/cx-diff-answers.js). */
module.exports = {
  order: 4725,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT }) => require('../lib/cx-diff-answers').run({ page, call, check, shot, until, sleep, frameWith, out: OUT }),
};
