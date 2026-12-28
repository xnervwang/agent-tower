// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The stop button leaves the keyboard in the message box on a Claude Code, an OpenCode and a Codex page; and with
   an OpenCode or a Codex conversation in a chat tab and another in the chat sidebar, Cmd+Esc goes back to the page
   that had the keyboard last (lib/page-focus-keys.js). */
module.exports = {
  order: 4900,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root }) => require('../lib/page-focus-keys').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
