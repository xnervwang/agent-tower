// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The new look's caret at the end of a Claude Code call's row: after Declined, pointed at on the pill or the caret, in
   the text's colour; after Failed one button with it, "Failed, diff"; a count's button keeping its figures in a
   selection and a double click or a press on its caret selecting nothing; a Write's "3 lines" while it writes, and
   Command while a command's request waits, buttons with the caret; in a dark, a light and a high contrast theme, on
   the stand-in claude program, which holds the Write's result back until the step lets it (lib/claude-row-carets.js). */
module.exports = {
  order: 3980,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-row-carets').run({ page, call, check, shot, until, folder: p.folder, root }),
};
