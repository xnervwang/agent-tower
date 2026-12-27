// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-model-saved.js: the
   models of claude-default-label.js with an Opus row before Sonnet, listed by the inference profile the Default resolves
   to, as Claude Code 2.1.347 lists them on Bedrock with no model in the settings. And as Claude Code applies a model:
   until set_model picks one other than Default, the one its --model argument names, `default` being its Default's
   whatever the settings name; without one, the `model` of the user settings it reads (settings.json in
   CLAUDE_CONFIG_DIR, else in ~/.claude), read again at each get_settings as the program follows a change of the file,
   and its Default's with none. get_settings names that model of the settings as `effective.model` and the model applied
   by the one the list resolves it to. set_model is logged as claude-default-label.js logs it, to
   CLAUDE_DEFAULT_LABEL_LOG. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const listed = require('./claude-default-label');

const DEFAULT = listed.MODELS[0];
const OPUS = Object.freeze({ value: DEFAULT.resolvedModel, resolvedModel: DEFAULT.resolvedModel, displayName: 'Opus',
  description: 'Opus 5.5 · For complex work and everyday tasks', supportsEffort: true, supportedEffortLevels: DEFAULT.supportedEffortLevels });
const MODELS = Object.freeze([DEFAULT, OPUS, ...listed.MODELS.slice(1)]);

/* The model set_model last moved to, '' until then. */
let picked = '';
/* The model the program was started on (--model), '' for none. */
const started = (() => { const i = process.argv.indexOf('--model'); return i >= 0 ? String(process.argv[i + 1] || '') : ''; })();

/* The `model` of the user settings, '' when they name none or cannot be read. */
function settingsModel() {
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  try {
    const d = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
    return d && typeof d.model === 'string' ? d.model : '';
  } catch (_) { return ''; }
}

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    return { ...defaults(request), models: MODELS.map((m) => ({ ...m, ...(m.supportedEffortLevels ? { supportedEffortLevels: m.supportedEffortLevels.slice() } : {}) })) };
  }
  if (request.subtype === 'set_model') picked = typeof request.model === 'string' ? request.model : '';
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    const named = settingsModel();
    /* Default picked hands the choice back to the settings. */
    const value = (picked !== 'default' && picked) || (!picked && started) || named || 'default';
    const m = MODELS.find((x) => x.value === value);
    return { ...d, effective: { ...d.effective, ...(named ? { model: named } : {}) }, applied: { ...d.applied, model: m ? m.resolvedModel : value, effort: listed.EFFORT } };
  }
  return listed.control(request, defaults);
}

module.exports = { control, MODELS };
