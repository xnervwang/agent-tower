// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the probe of Claude Code's own side bar,
   test/vscode/chat/lib/side-plus-official.js: the lifecycle reports of claude-midturn.js, and two models, a Default
   that resolves to the stand-in's own model and a second one, Stand-in 2, so that a new conversation's page has another
   model to switch to. It applies a model as the program does: the latest of the one --model names, the one set_model
   picks and the one the flag settings name (apply_flag_settings with a null `model` gives the choice back); else the
   `model` of the user settings (settings.json in CLAUDE_CONFIG_DIR, else in ~/.claude), read again at each get_settings; else Default.
   Claude Code's panel saves a model picked in it to those settings and applies it with apply_flag_settings. After a
   set_model it prints what Claude Code prints after a switch, as cc-probe-models.js does. model() names the model for
   each turn and get_settings says it is applied, with the settings' model as the effective one. Each control request it
   gets is appended to CLAUDE_STAND_IN_LOG as { pid, control, model, settings, userModel } (the request's model and
   flag settings, and the settings' model as it is then), beside the line the stand-in writes as it starts, so that the
   probe reads which model each program started on and which ones it was asked to move to. */
const fs = require('fs');
const os = require('os');
const path = require('path');

const OWN = 'claude-stand-in-1';
const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: OWN, displayName: 'Default', description: 'Use the default model (currently Stand-in 1)', supportsEffort: false }),
  Object.freeze({ value: 'claude-stand-in-2', resolvedModel: 'claude-stand-in-2', displayName: 'Stand-in 2', description: 'Stand-in model number 2', supportsEffort: false }),
]);
/* An option's value from `--name value` or `--name=value`, '' without it. */
const arg = (name) => {
  const a = process.argv;
  const i = a.indexOf(name);
  if (i >= 0) return String(a[i + 1] || '');
  const joined = a.find((x) => x.startsWith(`${name}=`));
  return joined ? joined.slice(name.length + 1) : '';
};
const SESSION = arg('--resume') || arg('--session-id') || '00000000-0000-4000-8000-000000000000';
/* The listed model named `name` by its value or the model it resolves to; Default for any other. */
const listed = (name) => MODELS.find((m) => m.value === name || m.resolvedModel === name) || MODELS[0];

/* The `model` of the user settings, '' when they name none or cannot be read. */
function userModel() {
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  try {
    const d = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
    return d && typeof d.model === 'string' ? d.model : '';
  } catch (_) { return ''; }
}

/* The model asked for last by --model, set_model or the flag settings, '' for none. */
let asked = arg('--model');
let seq = 0;
const model = () => listed(asked || userModel() || 'default').resolvedModel;

function note(request) {
  if (!process.env.CLAUDE_STAND_IN_LOG) return;
  const line = { pid: process.pid, control: String(request.subtype || ''), ...(typeof request.model === 'string' ? { model: request.model } : {}),
    ...(request.settings && typeof request.settings === 'object' ? { settings: request.settings } : {}), userModel: userModel() };
  try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify(line)}\n`); } catch (_) { /* no log */ }
}

function control(request, defaults) {
  note(request);
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map((m) => ({ ...m })) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    const named = userModel();
    return { ...d, effective: { ...d.effective, ...(named ? { model: named } : {}) }, applied: { ...d.applied, model: model() } };
  }
  if (request.subtype === 'apply_flag_settings' && request.settings && 'model' in request.settings) {
    asked = typeof request.settings.model === 'string' ? request.settings.model : '';
    return undefined;
  }
  if (request.subtype === 'set_model') {
    asked = typeof request.model === 'string' ? request.model : '';
    const set = model();
    /* After the answer, as the program sends it. */
    setImmediate(() => {
      process.stdout.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: `<local-command-stdout>Set model to \`${set}\`</local-command-stdout>` },
        session_id: SESSION, parent_tool_use_id: null, uuid: `00000000-0000-4000-9200-${String(++seq).padStart(12, '0')}`, timestamp: new Date().toISOString(),
        isReplay: true, local_command_run: { command: 'model', args: String(request.model || 'default') } })}\n`);
    });
    return {};
  }
  return undefined;
}

module.exports = { lifecycle: true, control, model, MODELS };
