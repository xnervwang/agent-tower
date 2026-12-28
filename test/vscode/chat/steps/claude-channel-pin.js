// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code conversation that names no channel keeps the one it started on once another channel, with no sign-in
   and a Claude Code folder of its own, is put first: no sign-in page, and the next message answered by the program
   it started on; a new conversation then starts on the first channel (lib/claude-channel-pin.js). */
module.exports = {
  order: 2150,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-channel-pin').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
