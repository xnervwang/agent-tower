// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A click on the file an Edit's row names opens it beside the chat with the call's new text selected and in the
   middle of the editor, also in a file of CRLF lines; where the file was changed again since, it opens as any other
   file, on the stand-in claude program (lib/claude-edit-search.js). */
module.exports = {
  order: 3840,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-edit-search').run({ page, call, check, shot, until, folder: p.folder, root }),
};
