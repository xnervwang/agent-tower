// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How Claude Code's questions look in a tab and in the secondary side bar: a question with previews, the row of a
   question of two options, the Focus view lines of a turn of two questions and of a declined one, the log's end as
   Focus view goes off, and Ctrl+Alt+F in the side bar (lib/claude-ask-look.js). */
module.exports = {
  order: 4677,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-ask-look').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
