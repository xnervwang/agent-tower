// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Call rows on a Claude Code page: the words of a failed command and of an MCP call as one run of text, what an MCP
   call works on in a part of its own after the tool's name, a zero width space in a folder name written out, a
   PowerShell call drawn like a Bash call, and an MCP call's input under Request, one field per line. In Dark Modern
   and Light Modern, on the stand-in claude program (lib/claude-call-heads.js). */
module.exports = {
  order: 5350,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-call-heads').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
