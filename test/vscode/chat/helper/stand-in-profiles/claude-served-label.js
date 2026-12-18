// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-served-label.js: it
   lists models as Claude Code lists them on Bedrock, in the shape of its answer to initialize: its Default resolving to
   Opus 5.5's inference profile, Sonnet and Opus named by their family alone, and Opus 4.8 and Sonnet 4.6 by family and
   version, each listed by its own profile. It moves between them on set_model and says on get_settings the model it
   then applies, the resolved one of the model picked, at Medium. CLAUDE_SERVED_LABEL_LOG, when set, names a file it
   appends a JSON line to for each set_model ({ subtype, model }). With CLAUDE_SERVED_LABEL_HAIKU set it lists Haiku 5.5
   after them, so that its list differs from the one the profile's program listed before. */
const fs = require('fs');

const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const row = (value, displayName, description, resolvedModel = value) => Object.freeze({ value, resolvedModel, displayName, description, supportsEffort: true, supportedEffortLevels: LEVELS });
const MODELS = Object.freeze([
  row('default', 'Default', 'Use the default model (currently Opus 5.5)', 'us.anthropic.claude-opus-5-5'),
  row('us.anthropic.claude-sonnet-5-5', 'Sonnet', 'Sonnet 5.5 · Most efficient for simpler tasks'),
  row('us.anthropic.claude-sonnet-4-6', 'Sonnet 4.6', 'Sonnet 4.6 · Previous Sonnet'),
  row('us.anthropic.claude-opus-5-5', 'Opus', 'Opus 5.5 · Most capable for complex work'),
  row('us.anthropic.claude-opus-4-8', 'Opus 4.8', 'Opus 4.8 · Previous Opus'),
]);
const HAIKU = row('us.anthropic.claude-haiku-5-5', 'Haiku', 'Haiku 5.5 · Fastest for quick answers');
const EFFORT = 'medium';

/* The model set_model last moved to, 'default' until then. */
let picked = 'default';
const applied = () => ([...MODELS, HAIKU].find((m) => m.value === picked) || MODELS[0]).resolvedModel;

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const listed = process.env.CLAUDE_SERVED_LABEL_HAIKU ? [...MODELS, HAIKU] : MODELS;
    return { ...defaults(request), models: listed.map((m) => ({ ...m, supportedEffortLevels: m.supportedEffortLevels.slice() })) };
  }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, model: applied(), effort: EFFORT } };
  }
  if (request.subtype === 'set_model') {
    picked = [...MODELS, HAIKU].some((m) => m.value === request.model) ? request.model : 'default';
    if (process.env.CLAUDE_SERVED_LABEL_LOG) {
      try { fs.appendFileSync(process.env.CLAUDE_SERVED_LABEL_LOG, `${JSON.stringify({ subtype: request.subtype, model: request.model })}\n`); } catch (_) { /* no log */ }
    }
    return {};
  }
  return undefined;
}

module.exports = { control, MODELS, EFFORT };
