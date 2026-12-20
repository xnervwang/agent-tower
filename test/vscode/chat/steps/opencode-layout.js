// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1270,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, chatUris, front, OUT }) => require('../lib/opencode-layout').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, chatHome: p.agentHome, chatUris, front, folder: p.folder, out: OUT }),
};
