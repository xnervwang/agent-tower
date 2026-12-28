// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A thought the model wrote as narration: a thinking row while its words stream, then in its place one row drawn as
   the model's words with " · summary" after them, kept in view in Focus view and left out of /copy, on the stand-in
   claude program (lib/claude-narration-words.js). */
module.exports = {
  order: 5798,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-narration-words').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
