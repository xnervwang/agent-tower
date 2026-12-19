// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the model list of a conversation whose model a
   later list no longer has (test/vscode/chat/lib/claude-model-own-row.js, lib/cc-probe.js ownrow), on top of
   cc-probe.js: a program started before the file SECOND_MARK names exists lists FIRST, Sonnet 4.6 among its models; one
   started after lists SECOND, Opus 4.1 in its place; both with LOCKED, a model the account cannot use. Each takes the
   three usual efforts with Medium applied; set_model moves the program to the row picked (Default for one neither list
   has), whose model it then applies: model() names it for each turn's init and each answer, and get_settings says it
   is applied. */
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
/* The file whose being there has a program list SECOND: beside the stand-in's log, which each page's channel names. */
const SECOND_MARK = (log = process.env.CLAUDE_STAND_IN_LOG || '') => (log ? `${log}.second` : '');

/* The list this program gives, read once as it answers initialize. */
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
