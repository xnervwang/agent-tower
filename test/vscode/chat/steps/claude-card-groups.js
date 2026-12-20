// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a screen reader calls an open request's card on Claude Code and OpenCode pages, read from the page's
   accessibility tree: the card a group named for what it waits for, an Edit's or a plan's holding the group "Details
   of the request" with the question and the change in it, the answers after it, folded or not, in a dark and a light
   theme, the card's layout as before; a question's card with no details group; none left once answered, on the
   stand-in claude program (lib/claude-card-groups.js). */
module.exports = {
  order: 3000,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-groups').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
