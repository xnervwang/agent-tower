// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The released package in a window left as it is and the package under test in a window opened beside it, in one
   VS Code on a home of its own: neither writes the user's files, the plugin's copies or the other shared files over and
   over while both run (lib/version-side-by-side.js). It runs only when AGENT_TOWER_CHAT_UI_STEPS names it, before a
   release: it watches for about 14 minutes. version-side-by-side-close closes the older window of such a pair. */
module.exports = {
  order: 525,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ check, shot, until, sleep, frameWith, ownWindow, root, p, vsix, code, OUT }) => require('../lib/version-side-by-side').run({ check, shot, until, sleep, frameWith, ownWindow, root, folder: p.folder, vsix, code, out: OUT },
    'version-side-by-side'),
};
