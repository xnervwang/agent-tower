// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How a long command wraps on Claude Code's command card, its lines 2ch in with an arrow before every row a line wraps
   onto, its short hyphenated words and steps whole until the box is too wide, as the Claude Code panel wraps it, in a
   dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-command-wrap.js). */
module.exports = {
  order: 2140,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-wrap').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
