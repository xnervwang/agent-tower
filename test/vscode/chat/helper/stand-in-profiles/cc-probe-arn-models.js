// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the probe of Bedrock profiles in the model menu
   (test/vscode/chat/lib/cc-probe.js arnmodels), on top of cc-probe.js. The program lists MODELS: the list the real
   program gives on Bedrock with its Opus and Sonnet set to application inference profiles (the Sonnet one with the 1M
   mark) and a third profile as a custom option, with a made-up account and made-up profiles. Default resolves to the
   Opus profile and shows its ARN in its line; the Sonnet and Opus rows are named by their ARNs; the custom option's
   row shows its ARN both as its name and in its line; one more row is a model of the stand-in's own. Each takes the
   three usual efforts with Medium applied. set_model moves the program to the row picked (Default for one it does not
   list) and applies that row's model: model() names it for each turn's init and each answer, and get_settings says it
   is applied. */
const base = require('./cc-probe');

const LEVELS = Object.freeze(['low', 'medium', 'high']);
const OPUS = 'arn:aws:bedrock:us-east-1:111122223333:application-inference-profile/abcd1234';
const SONNET = 'arn:aws:bedrock:us-east-1:111122223333:application-inference-profile/wxyz5678[1m]';
const CUSTOM = 'arn:aws:bedrock:us-east-1:111122223333:application-inference-profile/mnop9012';
const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: OPUS, displayName: 'Default', description: `Use the default model (currently ${OPUS})` }),
  Object.freeze({ value: 'sonnet', resolvedModel: SONNET, displayName: SONNET, description: 'Custom Sonnet model (1M context)' }),
  Object.freeze({ value: 'claude-stand-in-2', resolvedModel: 'claude-stand-in-2', displayName: 'Stand-in 2', description: 'Stand-in 2 \u00b7 Stand-in model number 2' }),
  Object.freeze({ value: 'opus', resolvedModel: OPUS, displayName: OPUS, description: 'Custom Opus model' }),
  Object.freeze({ value: CUSTOM, resolvedModel: CUSTOM, displayName: CUSTOM, description: `Custom model (${CUSTOM})` }),
]);

/* The row set_model last moved to, 'default' until then. */
let picked = 'default';
const model = () => (MODELS.find((m) => m.value === picked) || MODELS[0]).resolvedModel;

function control(request, defaults) {
  base.control(request, defaults);
  if (request.subtype === 'initialize') {
    return { ...defaults(request), models: MODELS.map((m) => ({ ...m, supportsEffort: true, supportedEffortLevels: LEVELS.slice() })) };
  }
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

module.exports = { lifecycle: true, control, model, MODELS, LEVELS };
