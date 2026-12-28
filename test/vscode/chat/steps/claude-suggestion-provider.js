// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's prompt suggestions on a third-party provider: none with the channel choosing Amazon Bedrock, the idle
   box saying Ask Claude in a dark and a light theme, and the suggestion with CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION on,
   on the stand-in claude program (lib/claude-suggestion-provider.js). */
module.exports = {
  order: 2800,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-suggestion-provider').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
