// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On Linux, with the conversations in the conversation host, the notice that a command an OpenCode conversation left
   detached is no longer running reaches the conversation with its tab closed, once (lib/opencode-detached-ends-host.js). */
module.exports = {
  order: 5531,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p }) => require('../lib/opencode-detached-ends-host').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, home: p.home }),
};
