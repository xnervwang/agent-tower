// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code card's long removed line cut to 120 characters, with "… N more characters" after it and "Long lines
   are cut here." and Open diff over the box, the lines of a change that all fit in the view drawn whole in a box of 20
   lines, every line hung 2 columns past its indent, as the Claude Code panel's new look draws them, in a dark, a light
   and a high contrast theme, on the stand-in claude program (lib/claude-card-long-lines.js). */
module.exports = {
  order: 4230,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-long-lines').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
