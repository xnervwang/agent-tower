// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode page's failed row has Copy and Bookmark, which keeps the error among the bookmarks, in a tab and in the
   side bar (lib/opencode-error-bookmark.js). */
module.exports = {
  order: 270,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, check, shot, until, sleep, real }) => require('../lib/opencode-error-bookmark').run({ page, call, check, shot, until, sleep, real }),
};
