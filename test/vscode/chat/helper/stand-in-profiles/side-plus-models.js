// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the probe of Claude Code's own side bar,
   test/vscode/chat/lib/side-plus-official.js: the lifecycle reports of claude-midturn.js, and two models, a Default
   that resolves to the stand-in's own model and a second one, Stand-in 2, so that a new conversation's page has another
   model to switch to. A program started with --model applies the one it names; set_model moves it to the one picked
   (Default for one it does not list), after which it prints what Claude Code prints after a switch, as cc-probe-models.js
   does. From then on model() names it for each turn and get_settings says it is applied. Each control request it gets
   is appended to CLAUDE_STAND_IN_LOG as { pid, control, model }, beside the line the stand-in writes as it starts, so
   that the probe reads which model each program was started with and which ones it was asked to switch to. */
const fs = require('fs');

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

/* The model it applies: the one --model names, then the one set_model last moved to. */
let picked = listed(arg('--model')).value;
let seq = 0;
const model = () => listed(picked).resolvedModel;

function note(request) {
  if (!process.env.CLAUDE_STAND_IN_LOG) return;
  const line = { pid: process.pid, control: String(request.subtype || ''), ...(typeof request.model === 'string' ? { model: request.model } : {}) };
  try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify(line)}\n`); } catch (_) { /* no log */ }
}

function control(request, defaults) {
  note(request);
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map((m) => ({ ...m })) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, model: model() } };
  }
  if (request.subtype === 'set_model') {
    picked = listed(typeof request.model === 'string' ? request.model : 'default').value;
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
