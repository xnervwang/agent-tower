// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 590,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, chatUris, root }) => require('../lib/host-alive').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, home: p.home, chatHome: p.agentHome, chatUris, root }),
};
