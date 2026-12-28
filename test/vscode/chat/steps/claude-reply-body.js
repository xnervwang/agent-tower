// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Selected text in a Claude Code reply and in the message box, in the colours the panel works out from the theme; a
   dark theme's links lightened once on a middling dark ground; the first word after the time line; and Copy and
   Bookmark under the reply of a turn stopped while the reply was being written. On the stand-in claude program
   (lib/claude-reply-body.js). */
module.exports = {
  order: 5390,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-reply-body').run({ page, call, check, shot, until, folder: p.folder, root }),
};
