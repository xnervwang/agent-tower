// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-usage-dialogs.js:
   get_context_usage gives a breakdown of a window of WINDOW tokens, USED of them in use, as Claude Code answers it: the
   system prompt and the messages in use, a buffer kept free for compacting, and the free space, so that Context usage
   draws its table with a swatch of each kind. */
const WINDOW = 200000;
const USED = 18500;
const BUFFER = 33000;

function control(request) {
  if (request.subtype === 'get_context_usage') {
    return { categories: [{ id: 'system_prompt', name: 'System prompt', tokens: 3500, kind: 'used' }, { id: 'messages', name: 'Messages', tokens: USED - 3500, kind: 'used' },
      { id: 'autocompact_buffer', name: 'Autocompact buffer', tokens: BUFFER, kind: 'buffer' }, { id: 'free_space', name: 'Free space', tokens: WINDOW - USED - BUFFER, kind: 'free' }],
    totalTokens: USED, maxTokens: WINDOW, rawMaxTokens: WINDOW, percentage: Math.round((USED / WINDOW) * 100), autoCompactThreshold: WINDOW - BUFFER,
    isAutoCompactEnabled: true, model: 'claude-stand-in-1', memoryFiles: [], agents: [] };
  }
  return undefined;
}

module.exports = { control, WINDOW, USED, BUFFER };
