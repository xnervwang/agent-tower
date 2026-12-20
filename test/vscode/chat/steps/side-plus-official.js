// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The New Session of Claude Code's own side bar and the New chat of Codex's, each in a VS Code of its own with only
   that extension, on a new conversation before its first message, for the comparison with the chat sidebar's +
   (lib/side-plus-official.js). */
module.exports = {
  order: 6710,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT }) => require('../lib/side-plus-official').run(corpusT),
};
