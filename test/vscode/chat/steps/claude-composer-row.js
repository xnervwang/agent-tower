// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's message box and its row of buttons, matching the Claude Code panel's new look: the / button's
   tooltip, a recent session's tooltip on its title only, the send button's tint and arrow in Plan and Accept edits
   with nothing to send, and the focus ring round the whole mode button. In a dark and a light theme, on the
   stand-in claude program (lib/claude-composer-row.js). */
module.exports = {
  order: 6040,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-composer-row').run({ page, call, check, shot, until, folder: p.folder, root }),
};
