// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code question cancelled from its card's close button, its row in the log as the Claude Code panel's new
   look draws it: "Declined" as a pill at the end of its title's line, its dot an empty ring in the quiet ink, its box
   framed and filled as a call's box with only the questions in it, in a dark, a light and a high contrast theme, on
   the stand-in claude program (lib/claude-ask-declined-row.js). */
module.exports = {
  order: 4670,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-ask-declined-row').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
