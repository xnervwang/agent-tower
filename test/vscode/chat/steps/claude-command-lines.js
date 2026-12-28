// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Shell commands of several lines folded by their lines: three lines and a count of the others with Open in editor,
   a script's lines after its here-document kept under a count between the lines, a long line held to two rows
   under Show more, in a dark, a light and a high contrast theme; the counts, Show less and Open in editor, on the
   stand-in claude program (lib/claude-command-lines.js). */
module.exports = {
  order: 5210,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-lines').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
