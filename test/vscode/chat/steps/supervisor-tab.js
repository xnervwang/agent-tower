// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where a conversation that a supervisor resumes from window A opens in window B: with --tab, behind the tab in
   front there, with a notification in A; with --show, in front, with B brought to the front; with neither, in no
   tab (lib/supervisor-tab.js). */
module.exports = {
  order: 5660,
  needs: [],
  runs: ['fake'],
  run: ({ routeArgs, frameWith, p }) => require('../lib/supervisor-tab').run({ ...routeArgs, frameWith, chatHome: p.agentHome }),
};
