// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The package under test in one VS Code and a second package of the same version, another build, in a VS Code started
   after it, both on a home of their own: the newer build's copies of the work plan plugin stay through both windows
   running, and neither writes the user's files (lib/version-builds-side-by-side.js). It runs only when
   AGENT_TOWER_CHAT_UI_STEPS names it, before a release: it takes about 14 minutes. version-side-by-side-builds-reload
   reloads and closes the older window of such a pair. */
module.exports = {
  order: 526,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ check, shot, until, sleep, ownWindow, root, p, vsix, OUT }) => require('../lib/version-builds-side-by-side').run({ check, shot, until, sleep, ownWindow, root, folder: p.folder, vsix, out: OUT },
    'version-side-by-side-builds'),
};
