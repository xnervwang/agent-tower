// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A reply drawn as agentTower.chat.replyStreaming says on a Claude Code, a Codex and an OpenCode page: by paragraphs
   the paragraph being written waits for its blank line, by lines the line being written for its end or about a
   second, and what was held shows whole as the turn ends; as it arrives each piece shows as it comes
   (lib/reply-streaming.js). */
module.exports = {
  order: 3725,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/reply-streaming').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
