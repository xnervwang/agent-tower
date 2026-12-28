// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code Write's row over a file that is there, before its result: the text it writes, numbered from 1, and
   its count of lines in the quiet ink, while its request waits and once declined, in a dark, a light and a high
   contrast theme; once allowed, the lines it changed, on the stand-in claude program (lib/claude-write-own-text.js). */
module.exports = {
  order: 2400,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-write-own-text').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
