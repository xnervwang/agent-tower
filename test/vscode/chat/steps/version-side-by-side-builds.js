// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The package under test in one VS Code and a second package of the same version, another build, in a VS Code started
   after it: the newer build's copies of the work plan plugin stay, through both windows running, the older window's
   reload and its close, and neither writes the user's files (lib/version-builds-side-by-side.js). It runs only when
   AGENT_TOWER_CHAT_UI_STEPS names it, before a release: it takes about 25 minutes. */
module.exports = {
  order: 526,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ check, shot, until, sleep, second, root, p, vsix, OUT }) => require('../lib/version-builds-side-by-side').run({ check, shot, until, sleep, second, root, folder: p.folder, home: p.home, agentHome: p.agentHome, codexHome: p.codexHome, vsix, out: OUT }),
};
