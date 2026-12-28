// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row under a Codex page's box, drawn like Codex's composer footer: IDE context, Plan and Goal as plain buttons
   with Codex's icons, Goal with a single Clear goal button, the send button with nothing to send, the / button's
   hover, and the placeholder on one line cut short with an ellipsis (lib/cx-cx101toolbar.js). */
module.exports = {
  order: 5740,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101toolbar').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
