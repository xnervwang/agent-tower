// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-effort-auto.js: the
   program lists a Default that takes the five efforts and a second model whose entry leaves supportsEffort out, as
   Claude Code lists some models; it moves between them on set_model, and says on get_settings the model it applies
   and no effort, as a program that has not said which effort it applies. */
/* The model the stand-in runs and reports. Default resolves to it, so the menu checks Default as it does with the
   real program. */
const OWN = 'claude-stand-in-1';
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: OWN, displayName: 'Default', description: 'Use the default model (currently Stand-in 1)',
    supportsEffort: true, supportedEffortLevels: LEVELS }),
  Object.freeze({ value: 'stand-in-quick', resolvedModel: 'stand-in-quick', displayName: 'Quick', description: 'A model with no effort field' }),
]);

/* The model set_model last moved to, 'default' until then. */
let picked = 'default';

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map((m) => ({ ...m, ...(m.supportedEffortLevels ? { supportedEffortLevels: m.supportedEffortLevels.slice() } : {}) })) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    const model = (MODELS.find((m) => m.value === picked) || MODELS[0]).resolvedModel;
    return { ...d, applied: { model } };
  }
  if (request.subtype === 'set_model') {
    picked = MODELS.some((m) => m.value === request.model) ? request.model : 'default';
    return {};
  }
  return undefined;
}

module.exports = { control, MODELS, LEVELS };
