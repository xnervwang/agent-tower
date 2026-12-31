// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The pinned copy of a message someone other than you sent says who sent it as its row does, on a Claude Code, an
   OpenCode, a Codex and an Antigravity page: the sender's round mark, name, what it is to this conversation and the
   time over its words, the supervisor's words under one a supervisor passed on, neither over your own; the copy keeps
   clear of the next message with them, and a click on a name in it opens what the row's name opens
   (lib/pin-sender.js). */
module.exports = {
  order: 4475,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, front, p, root }) => require('../lib/pin-sender').run({ page, call, ext, check, shot, until, sleep, frameWith, front, folder: p.folder, root }),
};
