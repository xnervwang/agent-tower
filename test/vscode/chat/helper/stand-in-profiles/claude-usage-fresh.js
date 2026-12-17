// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-usage-fresh.js: a
 * program on Amazon Bedrock (t1-menu-picks.js withAccount) whose Default resolves to claude-opus-5-5, which answers
 * get_usage with the session's figures, the time it has run (total_duration_ms) a minute longer at each answer, and
 * get_context_usage with an account of its context that names claude-opus-5-5 as its model, in the shapes Claude Code
 * 2.1.346 gives them. CLAUDE_USAGE_FRESH_LOG, when set, names a file it appends a JSON line to for each get_usage
 * answer ({ usage: n, wallMs }) before it gives it, so that the step knows which answer a dialog shows.
 */
const fs = require('fs');
const path = require('path');
const { withAccount } = require('./t1-menu-picks');

const MODEL = 'claude-opus-5-5';
const base = withAccount({ apiProvider: 'bedrock' });
/* The time the session has run at the n-th answer to get_usage, the first one n = 1. */
const wallOf = (n) => 7000 + 60000 * n;
const WINDOW = 200000;
const USED = 21000;
let answers = 0;

function usage() {
  answers += 1;
  const wallMs = wallOf(answers);
  if (process.env.CLAUDE_USAGE_FRESH_LOG) {
    try { fs.appendFileSync(process.env.CLAUDE_USAGE_FRESH_LOG, `${JSON.stringify({ usage: answers, wallMs })}\n`); } catch (_) { /* no log */ }
  }
  return {
    session: { total_cost_usd: 0.0123, total_api_duration_ms: 2100, total_duration_ms: wallMs, total_lines_added: 0, total_lines_removed: 0,
      model_usage: { [MODEL]: { inputTokens: 12, outputTokens: 34, cacheReadInputTokens: 20000, cacheCreationInputTokens: 954, webSearchRequests: 0, costUSD: 0.0123, contextWindow: WINDOW, maxOutputTokens: 32000 } } },
    subscription_type: null, rate_limits_available: false, rate_limits: null,
  };
}

function account() {
  const fixed = [['System prompt', 3000], ['System tools', 12000]];
  const buffer = 33000;
  const categories = [...fixed, ['Messages', USED - 15000]].map(([name, tokens]) => ({ name, tokens }));
  categories.push({ name: 'Free space', tokens: WINDOW - USED - buffer }, { name: 'Autocompact buffer', tokens: buffer });
  return {
    categories, totalTokens: USED, maxTokens: WINDOW, rawMaxTokens: WINDOW, percentage: Math.round((100 * USED) / WINDOW), model: MODEL,
    memoryFiles: [{ path: path.join(process.cwd(), 'CLAUDE.md'), type: 'Project', tokens: 0 }], mcpTools: [], agents: [],
    autoCompactThreshold: WINDOW - buffer, isAutoCompactEnabled: true,
  };
}

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const r = base(request, defaults);
    return { ...r, models: r.models.map((m) => (m.value === 'default' ? { ...m, resolvedModel: MODEL, displayName: 'Default (recommended)', description: 'Opus 5.5 for complex work' } : m)) };
  }
  if (request.subtype === 'get_usage') return usage();
  if (request.subtype === 'get_context_usage') return account();
  return base(request, defaults);
}

module.exports = { control, MODEL, wallOf };
