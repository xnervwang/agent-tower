// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Esc on an OpenCode request card that got the focus from the mouse (a click on its title, a press on an answer
   released off it, a click on its box for other words) and from the keyboard on its first answer: the request is
   denied and its command not run, on the fake backend (lib/opencode-request-escape-focus.js). */
module.exports = {
  order: 4090,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until }) => require('../lib/opencode-request-escape-focus').run({ page, call, check, shot, until }),
};
