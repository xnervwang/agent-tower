// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The effort slider of Claude Code's model popup as its panel's new look draws it, in a dark, a light and a high
   contrast theme, a press and the keys moving it, on the stand-in claude program (lib/claude-effort-slider.js). */
module.exports = {
  order: 1990,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-effort-slider').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
