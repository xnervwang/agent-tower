// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code conversation whose turn an update stops, with agentTower.chat.resumeInterruptedTurns on, is told so once
   in the newer host by an Agent Tower notice though a supervisor leads it, and an idle one is not; the idle one, its
   lead supervisor, gets one supervisor notice that Agent Tower resumed it; with the setting off, a second update tells
   neither anything (lib/host-handover-resume.js). */
module.exports = {
  order: 523,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, vsix, code, env, OUT }) => require('../lib/host-handover-resume').run({ check, shot, until, sleep, frameWith, second, root, folder: p.folder, home: p.home, vsix, code, env, out: OUT }),
};
