// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Sketch on the empty chat sidebar with each agent for new conversations, drawn there and sent with the message that
   starts the conversation: OpenCode's home page, with a picture pasted beside it, and Claude Code's and Codex's own
   pages for a new conversation (lib/side-sketch.js). */
module.exports = {
  order: 4920,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/side-sketch').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
