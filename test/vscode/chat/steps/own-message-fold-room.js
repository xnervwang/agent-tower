// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The room a long message of yours takes under its last words, folded and opened, on a Claude Code, a Codex and an
   OpenCode page in a dark and a light theme, Show more and Show less on its last line, by a click and the keyboard
   (lib/own-message-fold-room.js). */
module.exports = {
  order: 4440,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/own-message-fold-room').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
