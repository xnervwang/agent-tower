// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the turns in stand-in-turns/claude-side-notes.js
   (used by test/vscode/chat/lib/claude-side-notes.js and test/parts/96of-claude-side-notes.js). Its model list has the
   two models those turns name, Opus 5.5 and Sonnet 5.5. set_model switches to the named model, and get_settings then
   reports it as applied. Each apply_flag_settings request is logged as a JSON line to CLAUDE_SIDE_NOTES_LOG if that is
   set. get_usage gets an answer only after a limit turn has reported the 5-hour window (the turns' usageAnswer()). */
const fs = require('fs');
const turns = require('../stand-in-turns/claude-side-notes');

const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default', description: 'Opus 5.5', supportsEffort: false }),
  Object.freeze({ value: 'claude-opus-5-5', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', description: 'For complex work', supportsEffort: false }),
  Object.freeze({ value: 'claude-sonnet-5-5', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5', description: 'For everyday tasks', supportsEffort: false }),
]);

/* The model set_model last switched to; '' before any switch. */
let picked = '';

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map((m) => ({ ...m })) };
  if (request.subtype === 'get_usage') return turns.usageAnswer();
  if (request.subtype === 'set_model') { picked = typeof request.model === 'string' ? request.model : ''; return {}; }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    const m = MODELS.find((x) => x.value === picked);
    return { ...d, applied: { ...d.applied, model: m ? m.resolvedModel : 'claude-opus-5-5' } };
  }
  if (request.subtype === 'apply_flag_settings' && process.env.CLAUDE_SIDE_NOTES_LOG) {
    try { fs.appendFileSync(process.env.CLAUDE_SIDE_NOTES_LOG, `${JSON.stringify({ settings: request.settings || null })}\n`); } catch (_) { /* not logged */ }
  }
  return undefined;
}

module.exports = { control, MODELS };
