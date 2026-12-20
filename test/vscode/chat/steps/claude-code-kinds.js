// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The kinds the names and marks of a change's code and of a reply's code block are coloured in, as the Claude Code
   panel's new look tells them: names as variables, properties and functions, = and * as operators, a script's => as
   a declaration, a changed number in the strong ink, on the request cards, the calls' rows and a code block, in a
   dark and a light theme, on the stand-in claude program (lib/claude-code-kinds.js). */
module.exports = {
  order: 2930,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-code-kinds').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
