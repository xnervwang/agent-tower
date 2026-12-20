// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where a model picked from a Claude Code page's list goes: kept with its conversation by default, the user settings
   untouched; with agentTower.chat.rememberModelPerConversation off, saved as the user settings' model as Claude Code's
   panel saves it, Default taking it out, a settings file that is a link staying one; and which row the next new
   conversation's list checks, on the stand-in claude program (lib/claude-model-saved.js). */
module.exports = {
  order: 2780,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-model-saved').run({ page, call, check, shot, until, sleep, folder: p.folder, root, user: p.user }),
};
