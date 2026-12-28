// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Enter on the buttons of Claude Code's question card with both questions answered, as the Claude Code panel
   leaves it to them: another question's header goes to it with the focus on its picked answer, the shown one's
   header does nothing, the fold button folds and the cancel button cancels, none of them sending the answers, in
   a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-ask-tab-enter.js). */
module.exports = {
  order: 3490,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-tab-enter').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
