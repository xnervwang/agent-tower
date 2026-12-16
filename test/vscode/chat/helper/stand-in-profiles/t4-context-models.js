// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A profile of the stand-in claude program (../claude-stand-in.js) for the context steps of the chat window test
 * (lib/t4-context-ring.js, lib/t4-context-switch.js): a program that lists two models, the stand-in's own and its [1m]
 * version, which count the context in windows of 200,000 and 1,000,000 tokens and compact 33,000 tokens before the end
 * of each, as Claude Code lists a model and its long-context version. It lists /compact and /context among its
 * commands, moves between the two models on set_model and says the one it applies on get_settings, the [1m] mark only
 * in the effective model as Claude Code says it, and answers get_context_usage with an account of the context in the
 * window of the model it runs: a system prompt, tools, a CLAUDE.md in the folder it runs in and the messages, which
 * add up to the tokens the last call counted (counted()), then the free space and the buffer kept for compacting.
 *
 * A turn of stand-in-turns/t4-context-usage.js tells it what its call counted and reports the call in the window of
 * current(). T4_CONTEXT_LOG, when set, names a file it appends a JSON line to for each control request it sees
 * ({ subtype, model }).
 */
const fs = require('fs');
const path = require('path');

/* The stand-in's own model (claude-stand-in.js MODEL), read once the stand-in has started: it requires this file
   before its exports are set. */
const own = () => require('../claude-stand-in').MODEL;
const LONG = /\[1m\]$/i;
const BUFFER = 33000;
const FIXED = Object.freeze([['System prompt', 3000], ['System tools', 12000], ['Memory files', 1000]]);
const COMMANDS = Object.freeze([
  { name: 'compact', description: 'Clear conversation history but keep a summary in context', argumentHint: '<optional custom summarization instructions>' },
  { name: 'context', description: 'Visualize current context usage as a colored grid', argumentHint: '' },
]);

/* The model set_model last moved to, '' for the stand-in's own; the tokens the last call counted. */
let model = '';
let used = 0;

const current = () => model || own();
const windowOf = (m) => (LONG.test(String(m || '')) ? 1000000 : 200000);
const counted = (n) => { used = Math.max(0, Math.round(Number(n) || 0)); };

function note(req) {
  if (!process.env.T4_CONTEXT_LOG) return;
  try { fs.appendFileSync(process.env.T4_CONTEXT_LOG, `${JSON.stringify({ subtype: req.subtype, ...(req.model ? { model: req.model } : {}) })}\n`); } catch (_) { /* no log */ }
}

/* The account get_context_usage answers, in the shape Claude Code 2.1.346 gives it. */
function account() {
  const m = current();
  const max = windowOf(m);
  const fixed = FIXED.reduce((a, [, n]) => a + n, 0);
  const total = Math.max(fixed, used);
  const categories = [...FIXED, ['Messages', total - fixed]].filter(([, n]) => n > 0).map(([name, tokens]) => ({ name, tokens }));
  categories.push({ name: 'Free space', tokens: Math.max(0, max - total - BUFFER) }, { name: 'Autocompact buffer', tokens: BUFFER });
  return {
    categories, totalTokens: total, maxTokens: max, rawMaxTokens: max, percentage: Math.round((100 * total) / max), model: m,
    memoryFiles: [{ path: path.join(process.cwd(), 'CLAUDE.md'), type: 'Project', tokens: 1000 }], mcpTools: [], agents: [],
    autoCompactThreshold: max - BUFFER, isAutoCompactEnabled: true,
  };
}

function control(req, defaults) {
  note(req);
  if (req.subtype === 'initialize') {
    const base = own();
    return { ...defaults(req), commands: COMMANDS.map((c) => ({ ...c })), models: [
      { value: base, resolvedModel: base, displayName: 'Stand-in', description: 'The stand-in model', supportsEffort: false },
      { value: `${base}[1m]`, resolvedModel: `${base}[1m]`, displayName: 'Stand-in (1M context)', description: 'The stand-in model with a million tokens of context', supportsEffort: false },
    ] };
  }
  if (req.subtype === 'set_model') {
    const next = typeof req.model === 'string' ? req.model.trim() : '';
    model = next && next !== 'default' ? next : '';
    return { model: current() };
  }
  if (req.subtype === 'get_settings') {
    const m = current();
    return { effective: { model: m }, sources: [], applied: { model: m.replace(LONG, '') } };
  }
  if (req.subtype === 'get_context_usage') return account();
  return undefined;
}

module.exports = { control, current, windowOf, counted, BUFFER };
