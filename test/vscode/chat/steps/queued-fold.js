// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long queued message on a Claude Code and an OpenCode page, yours, one a supervisor passed on and one from another
   conversation, folded as your sent messages are, opened with Show more and folded again with Show less, staying as it
   was while the queue is drawn anew (lib/queued-fold.js). */
module.exports = {
  order: 4441,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/queued-fold').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
