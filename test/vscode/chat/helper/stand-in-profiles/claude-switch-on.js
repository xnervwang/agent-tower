// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-switch-on.js: the
   program lists MODELS, each taking the three usual efforts, Medium applied, and each able to turn thinking off, so
   that the conversation offers Thinking, on; get_settings says Ultracode is available and on. The command menu then
   has two switches that are on, for Thinking and for Ultracode, and the model menu has only the Ultracode one. */
/* The model the stand-in runs and reports. Default resolves to it, so the menu checks Default as it does with the
   real program. */
const OWN = 'claude-stand-in-1';
const LEVELS = Object.freeze(['low', 'medium', 'high']);
const MODELS = Object.freeze([['default', 'Default', 'Use the default model (currently Stand-in 1)'], ['stand-in-2', 'Stand-in 2', 'Stand-in model number 2']]);

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, models: MODELS.map(([value, displayName, description]) => ({ value, resolvedModel: value === 'default' ? OWN : value,
      displayName, description, supportsEffort: true, supportedEffortLevels: LEVELS.slice(), supportsThinkingOff: true })) };
  }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, effort: 'medium', ultracode: true, ultracodeAvailable: true } };
  }
  return undefined;
}

module.exports = { control, MODELS, LEVELS };
