// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On a corpus, a Claude Code conversation with subagents opened 393 pixels wide and as wide as the editor area: no
   part of the row under the message box and not the box moves up or down as it opens, the page's frame is shown
   with its styles in, the agent map's and the filter's pills sit by the spacer, and the filter on a subagent the
   corpus names moves no other part of the row (lib/claude-corpus-row.js). */
module.exports = {
  order: 4850,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, corpus, p, root }) => require('../lib/claude-corpus-row').run({ page, call, check, shot, until, sleep, corpus, home: p.home, folder: p.folder, root }),
};
