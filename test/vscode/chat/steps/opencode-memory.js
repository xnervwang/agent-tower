// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1280,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, root, chatUris, front }) => require('../lib/opencode-memory').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, folder: p.folder, root, home: p.home, chatHome: p.agentHome, user: p.user, chatUris, front }),
};
