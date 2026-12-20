// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The states of a Claude Code request card's controls, drawn as in the Claude Code panel's new look: with keyboard
   focus the fold button has a ring inside its edge on the faint fill, and under the pointer in a high contrast theme
   a dashed frame. In a high contrast theme, keyboard focus fills the answer like the main button. The pointer over
   the arrow at the answer's end, which holds the second answer, lights only the arrow's strip. A question card's
   fold and cancel buttons under the pointer in a high contrast theme have the same dashed frame. On the stand-in
   claude program (lib/claude-card-controls.js). */
module.exports = {
  order: 6150,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-card-controls').run({ page, call, check, shot, until, folder: p.folder, root }),
};
