// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* /clear with words in a Claude Code conversation with no reply yet: a new conversation, none of the words sent, and
   only "The text after /clear wasn’t sent." on its page, in Dark Modern and Light Modern, on the stand-in claude
   program (lib/claude-clear-empty.js). */
module.exports = {
  order: 4940,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-clear-empty').run({ page, call, check, shot, until, folder: p.folder, root }),
};
