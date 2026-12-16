// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-model-saved.js: the
   models of claude-default-label.js, listed as Claude Code lists them on Bedrock, and as Claude Code applies a model:
   until set_model picks one other than Default, the `model` of the user settings it reads (settings.json in
   CLAUDE_CONFIG_DIR, else in ~/.claude), read again at each get_settings as the program follows a change of the file,
   and its Default's with none.
   get_settings names the model applied by the one the list resolves it to. set_model is logged as claude-default-label.js
   logs it, to CLAUDE_DEFAULT_LABEL_LOG. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const listed = require('./claude-default-label');

/* The model set_model last moved to, '' until then. */
let picked = '';

/* The `model` of the user settings, '' when they name none or cannot be read. */
function settingsModel() {
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  try {
    const d = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
    return d && typeof d.model === 'string' ? d.model : '';
  } catch (_) { return ''; }
}

function control(request, defaults) {
  if (request.subtype === 'set_model') picked = typeof request.model === 'string' ? request.model : '';
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    /* Default picked hands the choice back to the settings. */
    const value = (picked !== 'default' && picked) || settingsModel() || 'default';
    const m = listed.MODELS.find((x) => x.value === value);
    return { ...d, applied: { ...d.applied, model: m ? m.resolvedModel : value, effort: listed.EFFORT } };
  }
  return listed.control(request, defaults);
}

module.exports = { control };
