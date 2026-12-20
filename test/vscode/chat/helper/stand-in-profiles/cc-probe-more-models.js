// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js), built on cc-probe.js. The probe of the model menu's
   order, its More models row and its locked rows (test/vscode/chat/lib/cc-probe.js moremodels) runs with it. The
   program lists MODELS as Claude Code's protocol lists them for a claude.ai account, a shape the real program gives
   neither on Bedrock nor with an API key. The list has an alias's row early on and three older models marked overflow,
   one of them disabled. The initialize answer gives LOCKED as unavailable_models: two models the account cannot use,
   one of them also marked overflow. Each model offers the low, medium and high efforts, with Medium applied. set_model
   switches to the picked row, or to Default for a model not in the list; from then on model() reports that row's model
   in each turn's init and each answer, and get_settings reports it as applied. */
const base = require('./cc-probe');

const LEVELS = Object.freeze(['low', 'medium', 'high']);
const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)', description: 'Use the default model (currently Opus 5.5)' }),
  Object.freeze({ value: 'opusplan', resolvedModel: 'claude-opus-5-5', displayName: 'Opus Plan Mode', description: 'Opus in plan mode, else Sonnet \u00b7 an alias of opus and sonnet' }),
  Object.freeze({ value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus', description: 'Opus 5.5 \u00b7 For complex work and everyday tasks' }),
  Object.freeze({ value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet', description: 'Sonnet 5.5 \u00b7 Most efficient for simpler tasks' }),
  Object.freeze({ value: 'claude-opus-4-1', resolvedModel: 'claude-opus-4-1', displayName: 'Opus 4.1', description: 'Opus 4.1 \u00b7 Legacy', overflow: true }),
  Object.freeze({ value: 'claude-sonnet-4-6', resolvedModel: 'claude-sonnet-4-6', displayName: 'Sonnet 4.6', description: 'Sonnet 4.6 \u00b7 Legacy', overflow: true }),
  Object.freeze({ value: 'claude-haiku-4-5', resolvedModel: 'claude-haiku-4-5', displayName: 'Haiku 4.5', description: 'Haiku 4.5 \u00b7 Legacy', overflow: true, disabled: true }),
  Object.freeze({ value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku', description: 'Haiku 5.5 \u00b7 Fastest for quick answers' }),
]);
const LOCKED = Object.freeze([
  Object.freeze({ value: 'fable', resolvedModel: 'claude-fable-5-2', displayName: 'Fable', description: 'Fable 5.2 \u00b7 Not on your plan' }),
  Object.freeze({ value: 'claude-opus-4', resolvedModel: 'claude-opus-4', displayName: 'Opus 4', description: 'Opus 4 \u00b7 Not on your plan', overflow: true }),
]);

/* The row set_model last moved to, 'default' until then. */
let picked = 'default';
const model = () => (MODELS.find((m) => m.value === picked) || MODELS[0]).resolvedModel;
const offered = (m) => ({ ...m, supportsEffort: true, supportedEffortLevels: LEVELS.slice() });

function control(request, defaults) {
  base.control(request, defaults);
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map(offered), unavailable_models: LOCKED.map(offered) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, model: model(), effort: 'medium' } };
  }
  if (request.subtype === 'set_model') {
    picked = MODELS.some((m) => m.value === request.model) ? request.model : 'default';
    return {};
  }
  return undefined;
}

module.exports = { lifecycle: true, control, model, MODELS, LOCKED, LEVELS };
