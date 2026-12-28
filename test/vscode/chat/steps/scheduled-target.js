// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Scheduled tasks a model asks for that send to another conversation or start a new one each time, in a window of its
   own: the cards on the chat page of the conversation that asked, the approval dialogs naming where each sends, and the
   runs that go there at their time (lib/scheduled-target.js). */
module.exports = {
  order: 1816,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-target').run({ check, shot, until, sleep, ownWindow, root }),
};
