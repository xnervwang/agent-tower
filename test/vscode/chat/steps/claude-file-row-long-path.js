// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The rows of a Read and an Edit of files whose paths are longer than 200 characters, in the workspace and outside
   it, with the system's own separators: the file's name and then its folder, as the Claude Code panel takes them
   from the call's path, on the stand-in claude program (lib/claude-file-row-long-path.js). */
module.exports = {
  order: 3120,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-file-row-long-path').run({ page, call, check, shot, until, folder: p.folder, root }),
};
