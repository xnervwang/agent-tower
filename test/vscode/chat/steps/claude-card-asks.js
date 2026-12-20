// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a Claude Code request card says, as the Claude Code panel's new look says it: more than two rules named one
   by one in the second answer while that takes five of its lines, and read out in full; a switch to plan mode alone
   not named; a file's name in the title's lines, a backslash part of it on Linux and macOS; no View diff line; a
   Read headed by its file, its folder in full under it; the box of the input's fields of a Monitor, a WebSocket
   Monitor and an MCP tool's call, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-card-asks.js). */
module.exports = {
  order: 4870,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-card-asks').run({ page, call, check, shot, until, folder: p.folder, root }),
};
