// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Antigravity's work plan plugin put in place again while the stand-in agy runs in the plugin's folder, as agy's MCP
   server does, which on Windows keeps the folder from being renamed (lib/antigravity-plugin-busy.js). */
module.exports = {
  order: 6971,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, root }) => require('../lib/antigravity-plugin-busy').run({ page, call, ext, check, shot, until, sleep, root }),
};
