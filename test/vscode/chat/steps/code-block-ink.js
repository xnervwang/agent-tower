// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A reply's code block on a Claude Code and an OpenCode page: its plain text in the editor's text colour and its code
   in the kinds of a change's lines, in the Dark 2026, Light 2026 and high contrast themes, on the stand-in claude
   program and the fake backend (lib/code-block-ink.js). */
module.exports = {
  order: 1950,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/code-block-ink').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
