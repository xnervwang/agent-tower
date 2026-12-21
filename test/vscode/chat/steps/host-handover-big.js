// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The package under test installed over Agent Tower 1.6.0 from the Marketplace while its host has busy Claude Code
   conversations, three of them with 108 MB of records together: the earlier host stops them all and exits, each opens in the new host with its
   whole record and the message queued behind a stopped turn answered once, and a reload of the same build stops nothing
   (lib/host-handover-big.js). */
module.exports = {
  order: 522,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, vsix, code, env, OUT }) => require('../lib/host-handover-big').run({ check, shot, until, sleep, frameWith, second, root, folder: p.folder, home: p.home, vsix, code, env, out: OUT }),
};
