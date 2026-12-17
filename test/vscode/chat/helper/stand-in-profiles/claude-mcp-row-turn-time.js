// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-mcp-row-turn-time.js,
   answering get_context_usage as Claude Code does with tool search on for a conversation whose MCP servers give one
   tool the program loads up front (its server marks it anthropic/alwaysLoad) and two it defers until the model
   searches for them: "MCP tools", a category the program has loaded, after the system tools, and
   "MCP tools (deferred)", which it marks isDeferred; the system tools it defers likewise. */
const WINDOW = 400000;
const USED = 14938;
const LOADED_MCP = 297;
const DEFERRED_MCP = 598;

const cat = (id, name, tokens, kind, deferred) => ({ id, name, tokens, color: 'inactive', ...(deferred ? { isDeferred: true } : {}), kind });

function control(request) {
  if (request.subtype !== 'get_context_usage') return undefined;
  return {
    categories: [cat('system_prompt', 'System prompt', 2349, 'used'), cat('system_tools', 'System tools', 10221, 'used'),
      cat('mcp_tools', 'MCP tools', LOADED_MCP, 'used'), cat('mcp_tools_deferred', 'MCP tools (deferred)', DEFERRED_MCP, 'deferred', true),
      cat('system_tools_deferred', 'System tools (deferred)', 11850, 'deferred', true), cat('skills', 'Skills', 2071, 'used'),
      cat('autocompact_buffer', 'Autocompact buffer', 33000, 'buffer'), cat('free_space', 'Free space', WINDOW - USED - 33000, 'free')],
    totalTokens: USED, maxTokens: WINDOW, rawMaxTokens: WINDOW, percentage: Math.round((USED / WINDOW) * 100),
    autoCompactThreshold: WINDOW - 33000, isAutoCompactEnabled: true, model: 'claude-stand-in-1', memoryFiles: [], agents: [],
    mcpTools: [{ name: 'mcp__stand-in__loaded', serverName: 'stand-in', tokens: LOADED_MCP, isLoaded: true },
      { name: 'mcp__stand-in__held', serverName: 'stand-in', tokens: DEFERRED_MCP, isLoaded: false }],
  };
}

module.exports = { control, WINDOW, USED, LOADED_MCP, DEFERRED_MCP };
