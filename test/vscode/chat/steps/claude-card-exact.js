// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code request card exactly 6px above the message box, whatever fraction of a pixel the bar's height is; an
   MCP tool's grant named "this tool"; and a folded question card with its fold button in its cancel button's place.
   In Dark 2026 and Light 2026, on the stand-in claude program (lib/claude-card-exact.js). */
module.exports = {
  order: 6170,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root }) => require('../lib/claude-card-exact').run({ page, call, check, shot, until, frameWith, folder: p.folder, root }),
};
