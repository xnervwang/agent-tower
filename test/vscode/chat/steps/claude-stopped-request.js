// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code call whose request card was still waiting when Stop was pressed: its row ends in Interrupted and its
   change is named "Stopped: …", an Edit declined with No ends in Declined and is named "Not applied: …", both end
   words drawn alike, in a dark and a light theme and once the conversation is opened again from its transcript, on
   the stand-in claude program (lib/claude-stopped-request.js). */
module.exports = {
  order: 3030,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-stopped-request').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, home: p.home }),
};
