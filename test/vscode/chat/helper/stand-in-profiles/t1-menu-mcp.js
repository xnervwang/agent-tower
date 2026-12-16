// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/t1-menu-mcp.js: mcp_status
   answers with the MCP servers of SERVERS, as Claude Code reports them: one of each of the project, local and user
   scopes, two claude.ai connectors that never connected, and the editor's server the engine gives the program itself
   (in process, named claude-vscode). Every other request is that of t1-menu-picks.js. */
const picks = require('./t1-menu-picks');

const SERVERS = Object.freeze([
  { name: 'docs', status: 'connected', scope: 'project', config: { type: 'stdio', command: 'docs-server', args: [] },
    serverInfo: { name: 'docs', version: '1.2.0' },
    tools: [{ name: 'search_pages', annotations: { readOnly: true } }, { name: 'delete_page', annotations: { destructive: true } }] },
  { name: 'tracker', status: 'needs-auth', scope: 'local', config: { type: 'http', url: 'https://tracker.example.com/mcp' } },
  { name: 'builds', status: 'failed', scope: 'user', config: { type: 'stdio', command: 'builds-server', args: [] },
    error: 'MCP error -32000: Connection closed' },
  { name: 'claude.ai Calendar', status: 'needs-auth', scope: 'claudeai', neverConnected: true,
    config: { type: 'claudeai-proxy', url: 'https://calendar.example.com/mcp', id: 'connector-calendar' } },
  { name: 'claude.ai Drive', status: 'needs-auth', scope: 'claudeai', neverConnected: true,
    config: { type: 'claudeai-proxy', url: 'https://drive.example.com/mcp', id: 'connector-drive' } },
  { name: 'claude-vscode', status: 'connected', scope: 'dynamic', config: { type: 'sdk', name: 'claude-vscode' },
    tools: [{ name: 'getDiagnostics', annotations: { readOnly: true } }] },
]);

function control(request, defaults) {
  if (request.subtype === 'mcp_status') return { mcpServers: JSON.parse(JSON.stringify(SERVERS)) };
  return picks.control(request, defaults);
}

module.exports = { control, SERVERS };
