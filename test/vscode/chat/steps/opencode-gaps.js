// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What an OpenCode page does that the steps above read only at rest: the row under the box across widths, the box
   growing, a message waiting, a request answered, a thinking row, a log scrolled up while a reply streams, frame by
   frame; a model, an effort and the chimes for whom; a reload of the page; the sidebar opening and switching; and a
   conversation of the conversation host opened after a reload (lib/opencode-gaps.js). */
module.exports = {
  order: 5560,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, chatUris, front, root, OUT }) => require('../lib/opencode-gaps').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, chatHome: p.agentHome, chatUris, front, folder: p.folder, root, out: OUT }),
};
