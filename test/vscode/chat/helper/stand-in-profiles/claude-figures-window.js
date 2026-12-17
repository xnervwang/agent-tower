// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-figures-window.js,
   answering as Claude Code does on Amazon Bedrock for a model whose own window is a million and that the settings name
   with the [1m] mark:
     initialize          the model list has a row for the model with the mark, which resolves to the model without it,
                         as Claude Code's list resolves "global.anthropic.claude-opus-5-5[1m]"
     get_settings        the settings name the model with the mark, the program applies it without
     get_context_usage   before the conversation's first turn has run, the program counts in a window it will lower to
                         400,000 (autoWindowAhead), the raw window of its answer being the model's million; once it
                         has, in the lowered one (autoWindow), the raw window of its answer being that one, as Claude
                         Code answers before and after its first turn; its count (USED_BEFORE, USED_AFTER) 3% and 6%
                         of the lowered window, by which the step tells each answer has come */
const MARKED = 'global.anthropic.claude-stand-in-1[1m]';
const RESOLVED = 'global.anthropic.claude-stand-in-1';
const LOWERED = 400000;
const USED_BEFORE = 13035;
const USED_AFTER = 24000;
const { RUNS, WINDOW } = require('../stand-in-turns/claude-figures-window');

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, account: { apiProvider: 'bedrock' }, models: [{ value: 'default', resolvedModel: RESOLVED, displayName: 'Default', description: 'The stand-in model', supportsEffort: false },
      { value: MARKED, resolvedModel: RESOLVED, displayName: 'Stand-in 1', description: 'The stand-in model with its window', supportsEffort: false }] };
  }
  if (request.subtype === 'get_settings') return { effective: { model: MARKED }, sources: [], applied: { model: RESOLVED } };
  if (request.subtype === 'get_context_usage') {
    const used = RUNS.done ? USED_AFTER : USED_BEFORE;
    const raw = RUNS.done ? LOWERED : WINDOW;
    return { categories: [{ id: 'system_prompt', name: 'System prompt', tokens: 2400, kind: 'used' }, { id: 'messages', name: 'Messages', tokens: used - 2400, kind: 'used' },
      { id: 'autocompact_buffer', name: 'Autocompact buffer', tokens: 33000, kind: 'buffer' }, { id: 'free_space', name: 'Free space', tokens: raw - used - 33000, kind: 'free' }],
    totalTokens: used, maxTokens: raw, rawMaxTokens: raw, ...(RUNS.done ? { autoWindow: LOWERED, autocompactSource: 'experiment' } : { autoWindowAhead: LOWERED, autocompactSource: 'model-default' }),
    percentage: Math.round((used / raw) * 100), autoCompactThreshold: raw - 33000, isAutoCompactEnabled: true, model: RESOLVED, memoryFiles: [], agents: [] };
  }
  return undefined;
}

module.exports = { control, MARKED, RESOLVED, LOWERED, USED_BEFORE, USED_AFTER };
