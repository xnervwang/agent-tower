// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a Codex conversation's page has around its log and message box, matching Codex's own page: the message box's
   placeholder in a new conversation's tab, during a turn and in a new chat in the side bar; an approval that comes in
   taking the focus on Allow once, but not from the Find in session bar, where Enter allows it; the log's scrollbar
   ending over the bottom bar; and a long title in the side bar's header cut with an ellipsis (lib/cx-frame.js). */
module.exports = {
  order: 5120,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-frame').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
