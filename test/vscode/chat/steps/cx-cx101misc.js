// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation's title in its tab's header, as a title button like the Claude Code panel's that renames the
   conversation; "Link copied!" with no close button; /approve's two-line rows; and the hover of a row in its rail's
   list (lib/cx-cx101misc.js). */
module.exports = {
  order: 5730,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101misc').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
