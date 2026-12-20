// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The rows Claude Code's panel draws in words of its own, a command's output, a todo list, an MCP result in JSON,
   wake-ups, a scheduled job, a refused command and a background subagent, drawn again from the transcript, with
   Focus view off and on, on the stand-in claude program (lib/claude-own-rows.js). */
module.exports = {
  order: 660,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-own-rows').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
