// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-look-sizes.js. The
   program lists MODELS, each with a description line, more of them than the model popup shows at once. Its Default
   resolves to the model the stand-in runs and reports (OWN), so the menu checks Default as it does for the real
   program. Every model takes the five efforts, with Medium applied; get_settings reports Ultracode as available and
   off; and get_status returns STATUS, two sections of facts for the Status dialog. */
const OWN = 'claude-stand-in-1';
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const MODELS = Object.freeze([['default', 'Default', 'Use the default model (currently Stand-in 1)'],
  ...Array.from({ length: 15 }, (_, i) => [`stand-in-${i + 1}`, `Stand-in ${i + 1}`, `Stand-in model number ${i + 1}`])]);

const STATUS = Object.freeze({ sections: [
  { title: 'Session', rows: [{ label: 'Version', value: '9.9.9' }, { label: 'Session name', value: 'look sizes' }, { label: 'Session type', value: 'interactive' }] },
  { title: 'Environment', rows: [{ label: 'Model', value: 'stand-in-1' }, { label: 'Setting sources', value: 'User settings' }] },
] });

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, models: MODELS.map(([value, displayName, description]) => ({ value, resolvedModel: value === 'default' ? OWN : value,
      displayName, description, supportsEffort: true, supportedEffortLevels: LEVELS.slice() })) };
  }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, effort: 'medium', ultracode: false, ultracodeAvailable: true } };
  }
  if (request.subtype === 'get_status') return STATUS;
  return undefined;
}

module.exports = { control, MODELS, LEVELS, STATUS };
