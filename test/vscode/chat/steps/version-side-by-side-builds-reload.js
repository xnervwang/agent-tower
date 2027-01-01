// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The package under test in one VS Code and a second package of the same version, another build, in a VS Code started
   after it, as version-side-by-side-builds has them: once the newer build's copies of the work plan plugin are in
   place the older window reloads and then closes, and neither the copies nor the user's files are written after
   either, the older window's log saying it left the newer build's Antigravity copy in place
   (lib/version-builds-side-by-side.js). It runs only when AGENT_TOWER_CHAT_UI_STEPS names it, before a release: it
   takes about 8 minutes. */
module.exports = {
  order: 528,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ check, shot, until, sleep, ownWindow, root, p, vsix, OUT }) => require('../lib/version-builds-side-by-side').run({ check, shot, until, sleep, ownWindow, root, folder: p.folder, vsix, out: OUT },
    'version-side-by-side-builds-reload'),
};
