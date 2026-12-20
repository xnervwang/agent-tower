// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation signed in through Amazon Bedrock: no Log out in its Settings menu, Log Out of Codex run anyway
   says why and logs nothing out, and the Command Palette then leaves it out (lib/cx-bedrocklogout.js). */
module.exports = {
  order: 5140,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-bedrocklogout').run({ page, call, check, shot, until, sleep, frameWith }),
};
