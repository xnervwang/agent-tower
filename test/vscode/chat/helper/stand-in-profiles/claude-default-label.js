// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-default-label.js: it
   lists models as Claude Code lists them on Bedrock, in the shape of its answer to initialize: its Default resolving to
   a Claude model's inference profile (resolvedModel), with a line that names that model, and Sonnet and Haiku listed by
   their own profiles. It moves between them on set_model and says on get_settings the model it then applies, the
   resolved one of the model picked, at Medium. CLAUDE_DEFAULT_LABEL_LOG, when set, names a file it appends a JSON line
   to for each set_model ({ subtype, model }). */
const fs = require('fs');

const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: 'global.anthropic.claude-opus-5-5', displayName: 'Default',
    description: 'Use the default model (currently Opus 5.5) · Routes requests worldwide', supportsEffort: true, supportedEffortLevels: LEVELS }),
  Object.freeze({ value: 'us.anthropic.claude-sonnet-5-5', resolvedModel: 'us.anthropic.claude-sonnet-5-5', displayName: 'Sonnet',
    description: 'Sonnet 5.5 · Most efficient for simpler tasks', supportsEffort: true, supportedEffortLevels: LEVELS }),
  Object.freeze({ value: 'us.anthropic.claude-haiku-5-5', resolvedModel: 'us.anthropic.claude-haiku-5-5', displayName: 'Haiku',
    description: 'Haiku 5.5 · Fastest for quick answers', supportsEffort: false }),
]);
const EFFORT = 'medium';

/* The model set_model last moved to, 'default' until then. */
let picked = 'default';
const applied = () => (MODELS.find((m) => m.value === picked) || MODELS[0]).resolvedModel;

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map((m) => ({ ...m, ...(m.supportedEffortLevels ? { supportedEffortLevels: m.supportedEffortLevels.slice() } : {}) })) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, model: applied(), effort: EFFORT } };
  }
  if (request.subtype === 'set_model') {
    picked = MODELS.some((m) => m.value === request.model) ? request.model : 'default';
    if (process.env.CLAUDE_DEFAULT_LABEL_LOG) {
      try { fs.appendFileSync(process.env.CLAUDE_DEFAULT_LABEL_LOG, `${JSON.stringify({ subtype: request.subtype, model: request.model })}\n`); } catch (_) { /* no log */ }
    }
    return {};
  }
  return undefined;
}

module.exports = { control, MODELS, EFFORT };
