// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The small orange figure on the top edge of an open Claude Code request card, as the Claude Code panel's new look
   draws it: cell by cell in its colours, 20px in from the card's right edge with its foot on the card's top, the
   card 35px under the row above; climbing after 4s for a command and .26s for a question, its hand waving; not drawn
   in a high contrast theme, under a view of 600px or on a card that takes the room at the top; in a dark and a light
   theme, on the stand-in claude program (lib/claude-perch.js). */
module.exports = {
  order: 4270,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-perch').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
