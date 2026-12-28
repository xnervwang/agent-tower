// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 290,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, real, line, p, OUT, chatUris, front }) => require('../lib/gap-host').run({ page, call, ext, check, shot, until, sleep, frameWith, real, line, folder: p.folder, out: OUT, chatUris, front, home: p.agentHome }),
};
