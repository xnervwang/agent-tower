// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-switch-reload.js: it
   lists models as Claude Code lists them when its settings name a model for each family (ANTHROPIC_DEFAULT_SONNET_MODEL
   and the like), each family's row by its alias, and on set_model says what Claude Code says before it answers, the
   output of a /model it ran itself: "Set model to `sonnet (claude-sonnet-5-5)`" for an alias, the model it runs after
   it, and "Set model to `claude-opus-5-5`" for the Default. It says on get_settings the model it then applies, at
   Medium. CLAUDE_SWITCH_RELOAD_LOG, when set, names a file it appends a JSON line to for each set_model ({ model }). */
const fs = require('fs');

const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default', description: 'Use the default model (currently Opus 5.5)',
    supportsEffort: true, supportedEffortLevels: LEVELS }),
  Object.freeze({ value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5', description: 'Custom Sonnet model (claude-sonnet-5-5)',
    supportsEffort: true, supportedEffortLevels: LEVELS }),
  Object.freeze({ value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku 5.5', description: 'Custom Haiku model (claude-haiku-5-5)', supportsEffort: false }),
]);
const EFFORT = 'medium';
const SESSION = (() => {
  const a = process.argv;
  for (const flag of ['--resume', '--session-id']) { const i = a.indexOf(flag); if (i >= 0 && a[i + 1]) return a[i + 1]; }
  return '00000000-0000-4000-8000-000000000000';
})();

/* The model set_model last moved to, 'default' until then, and how many it moved. */
let picked = 'default';
let seq = 0;
const rowOf = (value) => MODELS.find((m) => m.value === value) || MODELS[0];

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map((m) => ({ ...m, ...(m.supportedEffortLevels ? { supportedEffortLevels: m.supportedEffortLevels.slice() } : {}) })) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, model: rowOf(picked).resolvedModel, effort: EFFORT } };
  }
  if (request.subtype !== 'set_model') return undefined;
  picked = MODELS.some((m) => m.value === request.model) ? request.model : 'default';
  const row = rowOf(picked);
  const set = picked === 'default' ? row.resolvedModel : `${picked} (${row.resolvedModel})`;
  if (process.env.CLAUDE_SWITCH_RELOAD_LOG) {
    try { fs.appendFileSync(process.env.CLAUDE_SWITCH_RELOAD_LOG, `${JSON.stringify({ model: request.model })}\n`); } catch (_) { /* no log */ }
  }
  process.stdout.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: `<local-command-stdout>Set model to \`${set}\`</local-command-stdout>` },
    session_id: SESSION, parent_tool_use_id: null, uuid: `00000000-0000-4000-a000-${String(++seq).padStart(12, '0')}`, timestamp: new Date().toISOString(),
    isReplay: true, local_command_run: { command: 'model', args: String(request.model || 'default') } })}\n`);
  return { model: row.resolvedModel };
}

module.exports = { control, MODELS };
