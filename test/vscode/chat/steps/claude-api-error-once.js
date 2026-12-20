// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code turn that ends in an API error shows the error's words once, in its failed row, for each kind of
   failure, both as the program marks an API error and as an ordinary reply before the error, live and replayed from
   a transcript, on the stand-in claude program (lib/claude-api-error-once.js). */
module.exports = {
  order: 4320,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-api-error-once').run({ page, call, check, shot, until, folder: p.folder, root, home: p.home }),
};
