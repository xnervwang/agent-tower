// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The cards and dialogs of a Codex conversation's page, matching Codex's own page: a question with no countdown
   when Codex gives none, answered with its first answer by Enter from the empty message box or from that answer,
   which takes the focus when the keyboard is in no field; the Review hooks dialog closed by Esc; Shift+Tab's Full
   access asked in the page's own dialog; /status as a card over the message box, counting the last call's whole
   context; no stray dialog with the approval menu open; a subagent's request in Codex's words; a file's name whole
   before a long folder; the plan card's box cut with an ellipsis (lib/cx-cards.js). */
module.exports = {
  order: 5130,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cards').run({ page, call, check, shot, until, sleep, frameWith }),
};
