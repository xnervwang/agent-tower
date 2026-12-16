// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-look-sizes.js: the program
   lists MODELS, each with its line, more than the model popup shows at once; each takes the five efforts, Medium
   applied; and get_settings says Ultracode is available, off. */
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const MODELS = Object.freeze([['default', 'Default', 'Use the default model (currently Stand-in 1)'],
  ...Array.from({ length: 15 }, (_, i) => [`stand-in-${i + 1}`, `Stand-in ${i + 1}`, `Stand-in model number ${i + 1}`])]);

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, models: MODELS.map(([value, displayName, description]) => ({ value, resolvedModel: value === 'default' ? 'stand-in-1' : value,
      displayName, description, supportsEffort: true, supportedEffortLevels: LEVELS.slice() })) };
  }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, effort: 'medium', ultracode: false, ultracodeAvailable: true } };
  }
  return undefined;
}

module.exports = { control, MODELS, LEVELS };
