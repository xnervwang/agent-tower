// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a selection of a Claude Code change's lines takes and copies on its request card and its rows, a Write's whole
   box copying the text it wrote, the lines read laid out for a screen reader, and a Python parameter's self coloured
   as every self, in a dark and a light theme, on the stand-in claude program (lib/claude-diff-copy.js). */
module.exports = {
  order: 4060,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-copy').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
