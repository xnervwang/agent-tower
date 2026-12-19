// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js), built on cc-probe.js, for the model list of a
   conversation whose model a later list drops (test/vscode/chat/lib/claude-model-own-row.js, lib/cc-probe.js ownrow).
   A program started before the SECOND_MARK file exists lists FIRST, which has Sonnet 4.6; one started after it exists
   lists SECOND, with Opus 4.1 in that place. Both also list LOCKED, a model the account cannot use. Each model takes
   the three usual efforts with Medium applied. set_model switches to the picked row, or to Default for a model in
   neither list; from then on model() reports that row's model in each turn's init and each answer, and get_settings
   reports it as applied. */
const fs = require('fs');
const base = require('./cc-probe');

const LEVELS = Object.freeze(['low', 'medium', 'high']);
const row = (value, resolvedModel, displayName, description) => Object.freeze({ value, resolvedModel, displayName, description });
const DEFAULT = row('default', 'claude-opus-5-5', 'Default (recommended)', 'Use the default model (currently Opus 5.5)');
const OPUS = row('opus', 'claude-opus-5-5', 'Opus', 'Opus 5.5 \u00b7 For complex work and everyday tasks');
const SONNET = row('sonnet', 'claude-sonnet-5-5', 'Sonnet', 'Sonnet 5.5 \u00b7 Most efficient for simpler tasks');
const HAIKU = row('haiku', 'claude-haiku-5-5', 'Haiku', 'Haiku 5.5 \u00b7 Fastest for quick answers');
const FIRST = Object.freeze([DEFAULT, OPUS, SONNET, row('claude-sonnet-4-6', 'claude-sonnet-4-6', 'Sonnet 4.6', 'Sonnet 4.6 \u00b7 Legacy'), HAIKU]);
const SECOND = Object.freeze([DEFAULT, OPUS, SONNET, row('claude-opus-4-1', 'claude-opus-4-1', 'Opus 4.1', 'Opus 4.1 \u00b7 Legacy'), HAIKU]);
const LOCKED = Object.freeze([row('fable', 'claude-fable-5-2', 'Fable', 'Fable 5.2 \u00b7 Not on your plan')]);
/* The marker file next to the stand-in's log (each page's channel names the log); a program started while it exists
   lists SECOND. */
const SECOND_MARK = (log = process.env.CLAUDE_STAND_IN_LOG || '') => (log ? `${log}.second` : '');

/* The list this program gives, chosen once when it answers initialize. */
let list = null;
const listed = () => {
  if (!list) list = SECOND_MARK() && fs.existsSync(SECOND_MARK()) ? SECOND : FIRST;
  return list;
};
/* The row set_model last moved to, 'default' until then. */
let picked = 'default';
const model = () => ([...FIRST, ...SECOND].find((m) => m.value === picked) || DEFAULT).resolvedModel;
const offered = (m) => ({ ...m, supportsEffort: true, supportedEffortLevels: LEVELS.slice() });

function control(request, defaults) {
  base.control(request, defaults);
  if (request.subtype === 'initialize') return { ...defaults(request), models: listed().map(offered), unavailable_models: LOCKED.map(offered) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, model: model(), effort: 'medium' } };
  }
  if (request.subtype === 'set_model') {
    picked = [...FIRST, ...SECOND].some((m) => m.value === request.model) ? request.model : 'default';
    return {};
  }
  return undefined;
}

module.exports = { lifecycle: true, control, model, FIRST, SECOND, LOCKED, LEVELS, SECOND_MARK, offered };
