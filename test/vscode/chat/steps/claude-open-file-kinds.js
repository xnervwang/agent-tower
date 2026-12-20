// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The editor in front that is not a text editor of a file on disk: an image in the image preview, a notebook and an
   untitled document, each the open file as in the Claude Code panel, its pill lit under the box and the message
   going with the engine's <ide_opened_file> naming it, on the stand-in claude program (lib/claude-open-file-kinds.js). */
module.exports = {
  order: 3330,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-open-file-kinds').run({ page, call, check, shot, until, folder: p.folder, root }),
};
