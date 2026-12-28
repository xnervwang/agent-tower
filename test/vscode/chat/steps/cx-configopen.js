// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Open config.toml in the Codex Settings tab of a conversation whose group is locked: config.toml opens as one more
   tab of that group, as Codex's settings page opens it in its own group, with no new group beside it
   (lib/cx-configopen.js). */
module.exports = {
  order: 5500,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-configopen').run({ page, call, check, shot, until, sleep, frameWith }),
};
