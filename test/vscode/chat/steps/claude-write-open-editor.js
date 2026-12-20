// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Open in editor on a Claude Code Write's row that shows its whole text, its icon and the tab it opens, while the
   request waits, declined and for a file it made, in a dark, a light and a high contrast theme; the row of a Write
   that replaced the file keeps Open diff, on the stand-in claude program (lib/claude-write-open-editor.js). */
module.exports = {
  order: 3070,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-write-open-editor').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
