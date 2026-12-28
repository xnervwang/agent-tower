// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The released package in a window left as it is and the package under test in a window opened beside it, in one
   VS Code: neither writes the user's files, the plugin's copies or the other shared files over and over
   (lib/version-side-by-side.js). It runs only when AGENT_TOWER_CHAT_UI_STEPS names it, before a release: it
   watches for about 20 minutes. */
module.exports = {
  order: 525,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ check, shot, until, sleep, frameWith, second, root, p, vsix, code, env, OUT }) => require('../lib/version-side-by-side').run({ check, shot, until, sleep, frameWith, second, root, folder: p.folder, home: p.home, agentHome: p.agentHome, codexHome: p.codexHome, vsix, code, env, out: OUT }),
};
