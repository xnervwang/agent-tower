// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The words at the end of a call's row by what the program says of the call: Not applied, nothing or Failed for a
   call declined where it did not say why, Declined where it did, "3 lines" for a Write whose result tells no lines
   it added, Failed for a command whose exit code its result names only on its last line, on the stand-in claude
   program (lib/claude-end-words.js). */
module.exports = {
  order: 2420,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-end-words').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
