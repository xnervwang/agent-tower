// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/t1-menu-mcp.js.
   mcp_status answers with the servers in SERVERS, as Claude Code reports them: one in each of the project, local and
   user scopes, two claude.ai connectors that never connected, and the editor's own server, which the engine gives the
   program (in process, named claude-vscode). The requests behind Customize's dialogs get answers shaped as Claude
   Code's: get_hooks_listing lists one hook that runs before Bash, the events PreToolUse and Stop, and no policy in the
   way; list_permission_rules gives the two allow rules in RULES from the user's settings, the MCP tool's rule with the
   description the program gives it, and the folder the session started in; get_memory_dialog gives the project's
   instructions and the auto-memory folder, with auto-memory on. Every other request is answered as in
   t1-menu-picks.js. */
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

const FOLDER = '/projects/stand-in/demo';
const RULES = Object.freeze(['mcp__docs__search_pages', 'Bash(npm test)']);

function control(request, defaults) {
  if (request.subtype === 'mcp_status') return { mcpServers: JSON.parse(JSON.stringify(SERVERS)) };
  if (request.subtype === 'get_hooks_listing') {
    const config = { type: 'command', command: 'echo stand-in' };
    return { hooks: [{ event: 'PreToolUse', matcher: 'Bash', source: 'userSettings', config, type: 'command', editable: { matcher: 'Bash', config } }],
      events: [{ name: 'PreToolUse', summary: 'Before tool execution', supportsMatcher: true, hookCount: 1 }], policy: { disabledByPolicy: false, managedOnly: false, pluginOnly: false, allDisabled: false, policyHookCount: 0 },
      eventCatalog: [{ name: 'PreToolUse', summary: 'Before tool execution', supportsMatcher: true }, { name: 'Stop', summary: 'Right before Claude concludes its response', supportsMatcher: false }] };
  }
  if (request.subtype === 'list_permission_rules') {
    return { state: { rules: RULES.map((rule) => ({ behavior: 'allow', source: 'userSettings', rule, editability: 'persistent',
      ...(rule.startsWith('mcp__') ? { description: { prefix: 'Any use of the ', emphasis: rule, suffix: ' tool' } } : {}) })), workspaceDirectories: [], originalCwd: FOLDER, managedOnly: false } };
  }
  if (request.subtype === 'get_memory_dialog') {
    return { files: [{ kind: 'project', path: `${FOLDER}/CLAUDE.md`, label: 'Project instructions', description: 'Saved in ./CLAUDE.md', exists: true }],
      folders: [{ kind: 'auto', path: '/projects/stand-in/memory/', label: 'Open auto-memory folder', description: '' }],
      auto_memory: { enabled: true, toggleable: true, status: 'on' }, auto_dream: { shown: false, enabled: false, toggleable: true, status: 'off', detail: '' } };
  }
  return picks.control(request, defaults);
}

module.exports = { control, SERVERS, RULES };
