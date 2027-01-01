// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The released package in a window left as it is and the package under test in a window opened beside it, in one
   VS Code on a home of its own, as version-side-by-side has them; once both windows have made their first pass of the
   Claude Code work plan since they started, the older window closes, and the newer puts each copy of the plugin in
   place at most once and then writes none of them nor the user's files (lib/version-side-by-side.js). It runs only when
   AGENT_TOWER_CHAT_UI_STEPS names it, before a release: it takes about 13 minutes. */
module.exports = {
  order: 527,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ check, shot, until, sleep, frameWith, ownWindow, root, p, vsix, code, OUT }) => require('../lib/version-side-by-side').run({ check, shot, until, sleep, frameWith, ownWindow, root, folder: p.folder, vsix, code, out: OUT },
    'version-side-by-side-close'),
};
