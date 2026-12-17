// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-popup-fit.js.
   get_context_usage gives one category of each kind that Claude Code names by an id (CATEGORIES), one whose id the
   panel does not know ("Plugins"), the space kept for compacting, and free space. get_status gives two sections; the
   second has "Organization policy", whose first word is wider than 40% of a narrow Status dialog. mcp_status gives no
   server. initialize lists the model as one that runs auto mode, as t2-cards-auto.js does, so a new conversation shows
   the auto mode line. */
const auto = require('./t2-cards-auto');
const WINDOW = 400000;
const CATEGORIES = Object.freeze([
  ['system_prompt', 'System prompt', 2400], ['system_tools', 'System tools', 9600], ['mcp_tools', 'MCP tools', 300],
  ['mcp_instructions', 'MCP server instructions', 200], ['custom_agents', 'Custom agents', 150], ['memory_files', 'Memory files', 900],
  ['skills', 'Skills', 2800], ['messages', 'Messages', 4900], ['plugins_extra', 'Plugins', 500],
]);
const USED = CATEGORIES.reduce((n, c) => n + c[2], 0);
const BUFFER = 33000;

const STATUS = Object.freeze({ sections: [
  { title: 'Session', rows: [{ label: 'Version', value: '9.9.9' }, { label: 'Session name', value: 'Stand-in popup fit' }, { label: 'API provider', value: 'Amazon Bedrock' }] },
  { title: 'Environment', rows: [{ label: 'Model', value: 'stand-in-model' }, { label: 'Setting sources', value: 'User settings' },
    { label: 'Organization policy', value: "not fetched: this session doesn't connect to the Anthropic API directly" }] },
] });

function control(request, defaults) {
  if (request.subtype === 'initialize') return auto.control(request, defaults);
  if (request.subtype === 'get_status') return STATUS;
  /* No MCP servers, so the dialog says there are none and shows Add server in its title bar. */
  if (request.subtype === 'mcp_status') return { mcpServers: [] };
  if (request.subtype !== 'get_context_usage') return undefined;
  return {
    categories: [...CATEGORIES.map(([id, name, tokens]) => ({ id, name, tokens, kind: 'used' })),
      { id: 'autocompact_buffer', name: 'Autocompact buffer', tokens: BUFFER, kind: 'buffer' },
      { id: 'free_space', name: 'Free space', tokens: WINDOW - USED - BUFFER, kind: 'free' }],
    totalTokens: USED, maxTokens: WINDOW, rawMaxTokens: WINDOW, percentage: Math.round((USED / WINDOW) * 100),
    autoCompactThreshold: WINDOW - BUFFER, isAutoCompactEnabled: true, model: 'claude-stand-in-1', memoryFiles: [], agents: [],
  };
}

module.exports = { control, CATEGORIES, STATUS, WINDOW };
