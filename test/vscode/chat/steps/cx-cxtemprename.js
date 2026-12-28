// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A temporary Codex conversation renamed from its tab's menu and its header's Chat actions once its first message is
   sent, and not before; its name kept without the hourglass, on the stand-in app-server (lib/cx-cxtemprename.js). */
module.exports = {
  order: 5480,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-cxtemprename').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
