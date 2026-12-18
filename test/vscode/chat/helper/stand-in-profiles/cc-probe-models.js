// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the model probe of
   test/vscode/chat/lib/cc-probe.js, on top of cc-probe.js: the program lists MODELS, a Default that resolves to the
   stand-in's own model and a second one, each taking the three usual efforts with Medium applied; set_model moves it to
   the one picked (Default for one it does not list), after which it says what Claude Code says after a switch, the
   output of a /model it ran itself, "Set model to `<the model it now applies>`" (as claude-switch-default.js does), and
   from then on applies that model: model() names it for each turn's init and each answer, and get_settings says it is
   applied. So a model picked between two turns is the model of the second. */
const base = require('./cc-probe');

const LEVELS = Object.freeze(['low', 'medium', 'high']);
const OWN = 'claude-stand-in-1';
const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: OWN, displayName: 'Default', description: 'Use the default model (currently Stand-in 1)' }),
  Object.freeze({ value: 'claude-stand-in-2', resolvedModel: 'claude-stand-in-2', displayName: 'Stand-in 2', description: 'Stand-in model number 2' }),
]);
const SESSION = (() => {
  const a = process.argv;
  for (const flag of ['--resume', '--session-id']) {
    const i = a.indexOf(flag);
    if (i >= 0 && a[i + 1]) return a[i + 1];
    const joined = a.find((x) => x.startsWith(`${flag}=`));
    if (joined) return joined.slice(flag.length + 1);
  }
  return '00000000-0000-4000-8000-000000000000';
})();

/* The model set_model last moved to, 'default' until then. */
let picked = 'default';
let seq = 0;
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
    const set = model();
    /* After the answer, as the program sends it. */
    setImmediate(() => {
      process.stdout.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: `<local-command-stdout>Set model to \`${set}\`</local-command-stdout>` },
        session_id: SESSION, parent_tool_use_id: null, uuid: `00000000-0000-4000-9100-${String(++seq).padStart(12, '0')}`, timestamp: new Date().toISOString(),
        isReplay: true, local_command_run: { command: 'model', args: String(request.model || 'default') } })}\n`);
    });
    return {};
  }
  return undefined;
}

module.exports = { lifecycle: true, control, model, MODELS, LEVELS };
