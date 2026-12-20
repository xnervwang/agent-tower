// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* More icons a Claude Code page takes from the Claude Code panel's own drawings: the slash on the commands button,
   the send arrows, the mode icons, the @ list's file and folder icons, Open in editor, a turn error's Copy and the
   tab's envelope once it is marked unread. On the stand-in claude program (lib/claude-official-glyphs.js). */
module.exports = {
  order: 5430,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root, w }) => require('../lib/claude-official-glyphs').run({ page, call, check, shot, until, folder: p.folder, root, proc: w.proc }),
};
