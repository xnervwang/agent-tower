// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The one waiting mark of a Claude Code and an OpenCode page: declared once among the page's style rules, the
   waiting row's dot and the folded card's dot of a Claude Code page in it in Dark 2026, Light 2026 and both high
   contrast themes, an OpenCode page's folded card's dot in it and its waiting row's dot grey, on the stand-in
   claude program and a made-up OpenCode turn (lib/claude-waiting-mark.js). */
module.exports = {
  order: 3640,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-waiting-mark').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
