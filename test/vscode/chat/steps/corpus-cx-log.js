// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The log of a conversation written by an older Codex, on Agent Tower's Codex page, read with OpenAI's codex
   program: its replies apart, the commands and file changes between them, your message's first line and its fenced
   code (lib/corpus-cx-log.js). */
module.exports = {
  order: 6810,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT }) => require('../lib/corpus-cx-log').run(corpusT),
};
