// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The edge round a Claude Code Edit's and Write's change on its row drawn by the change's box, as the new look draws
   it on its diff box: none on the row's body, 1px on the box in the body's colour and corners, the focus ring right
   inside it, the lines cut by the room inside it; a failed Edit's words above its lines keep the edge on the body;
   the same on an OpenCode page, on the stand-in claude program (lib/claude-diff-box-edge.js). */
module.exports = {
  order: 3880,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root }) => require('../lib/claude-diff-box-edge').run({ page, call, check, shot, until, frameWith, folder: p.folder, root }),
};
