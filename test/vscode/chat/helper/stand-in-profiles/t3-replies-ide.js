// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for lib/t3-replies-rows.js: it answers nothing itself
   and keeps the names of the MCP servers the engine gives the program in its initialize request (sdkMcpServers), so
   that a turn of the same program (../stand-in-turns/t3-replies-rows.js) calls the editor's tools by the server name
   the engine gave, as the program does. `editorServer()` is that name. */
const seen = { servers: [] };

function control(request) {
  if (request && request.subtype === 'initialize' && Array.isArray(request.sdkMcpServers)) seen.servers = request.sdkMcpServers.filter((s) => typeof s === 'string');
  return undefined;
}

/* The server the editor's tools are on: the one the engine names for them, else the only one it gave, else ''. */
function editorServer() {
  return seen.servers.find((s) => s === 'ide' || s === 'claude-vscode') || (seen.servers.length === 1 ? seen.servers[0] : '');
}

module.exports = { control, editorServer, seen };
