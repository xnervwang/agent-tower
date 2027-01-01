// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A long Codex conversation read a page at a time, as on Codex 0.177: opened with its latest turns, the turns before
   them coming in a page at a time as the log is scrolled to its top, each once and in order, until the first, and
   each page read as one request of the stand-in's (lib/cx-older-turns.js). */
module.exports = {
  order: 6395,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, OUT }) => require('../lib/cx-older-turns').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, out: OUT }),
};
