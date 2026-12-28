// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's empty page scrolling once what it holds does not fit over the message box, as the Claude
   Code panel's new look's column does: a lane of 8px at each side, its parts laid out as before while it fits, the
   pointer taken only while it scrolls, its thumb 4px wide 2px from the right, its ends fading, in a dark and a light
   theme, on the stand-in claude program (lib/claude-start-scroll.js). */
module.exports = {
  order: 4040,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-start-scroll').run({ page, call, check, shot, until, folder: p.folder, root }),
};
