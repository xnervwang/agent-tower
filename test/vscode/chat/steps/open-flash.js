// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A conversation with messages opened from its id, on an OpenCode, a Codex and a Claude Code page: from its first frame
   the page is not a new conversation's empty page (lib/open-flash.js). */
module.exports = {
  order: 4200,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root, OUT }) => require('../lib/open-flash').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root, out: OUT }),
};
