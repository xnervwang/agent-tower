// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A command's answer that the program gives as a note, both live and in a copy read from the transcript, and a
   command the transcript records, with its name in the command font. On the stand-in claude program
   (lib/claude-p9-notes.js). */
module.exports = {
  order: 5400,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-p9-notes').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
