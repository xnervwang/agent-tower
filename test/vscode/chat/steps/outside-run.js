// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 760,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, chatUris, root }) => require('../lib/outside-run').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, chatHome: p.agentHome, chatUris, root }),
};
