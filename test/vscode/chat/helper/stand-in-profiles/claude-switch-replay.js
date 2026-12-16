// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-switch-replay.js. It
   lists the models of claude-switch-reload.js, each family's row by its alias, and on set_model says what Claude Code
   says before it answers ("Set model to `sonnet (claude-sonnet-5-5)`", "Set model to `claude-opus-5-5`" for the
   Default), with the command it ran (local_command_run). With CLAUDE_STAND_IN_TRANSCRIPT=1 it keeps each switch in the
   transcript as Claude Code 2.1.347 keeps a switch a set_model request made, three records at the time of the switch:
   the caveat of a local command (isMeta), the /model it ran with its argument (noCommandRan), and its output, under the
   uuid the output came with. As Claude Code does, it writes them once the next message comes, before that message's
   record: written while no turn runs, they would be records the engine did not see its program send, which it takes
   for another process's (conversation.js catchUp). CLAUDE_SWITCH_RELOAD_LOG, when set, names a file it appends a JSON
   line to for each set_model ({ model }). */
const fs = require('fs');
const path = require('path');
const { MODELS } = require('./claude-switch-reload');

const EFFORT = 'medium';
const CAVEAT = '<local-command-caveat>The command below was run directly in Claude Code, not sent to you as a request, and its output goes straight to the user. It\'s recorded here as context for later messages.</local-command-caveat>';
const SESSION = (() => {
  const a = process.argv;
  for (const flag of ['--resume', '--session-id']) { const i = a.indexOf(flag); if (i >= 0 && a[i + 1]) return a[i + 1]; }
  return '00000000-0000-4000-8000-000000000000';
})();

/* The model set_model last moved to, 'default' until then, and how many records it made. */
let picked = 'default';
let seq = 0;
const rowOf = (value) => MODELS.find((m) => m.value === value) || MODELS[0];
const uuidOf = () => `00000000-0000-4000-b000-${String(++seq).padStart(12, '0')}`;

/* Appends `records` to the transcript, each after the last record there, with the time `at`. */
function keep(records, at) {
  if (process.env.CLAUDE_STAND_IN_TRANSCRIPT !== '1') return;
  /* Read here rather than at the top: the stand-in requires this profile before it has exported what it gives. */
  const file = require('../claude-stand-in').transcriptOf(SESSION, process.cwd());
  let parentUuid = null;
  try {
    const last = fs.readFileSync(file, 'utf8').trim().split('\n').pop();
    parentUuid = JSON.parse(last).uuid || null;
  } catch (_) { /* none yet */ }
  const lines = records.map((r) => {
    const line = { parentUuid, isSidechain: false, userType: 'external', cwd: process.cwd(), sessionId: SESSION, version: '2.1.347', type: 'user', ...r, timestamp: at };
    parentUuid = r.uuid;
    return JSON.stringify(line);
  });
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, `${lines.join('\n')}\n`); } catch (_) { /* no transcript */ }
}

/* The switches not yet in the transcript: [{ records, at }]. */
let pending = [];
const flush = () => { const p = pending; pending = []; for (const { records, at } of p) keep(records, at); };
/* A message the stand-in reads has the switches before it written first: this listener is added as the stand-in loads
   the profile, before its own, so it sees each line of its input first. */
if (require.main && path.basename(require.main.filename) === 'claude-stand-in.js') {
  let buf = '';
  process.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!pending.length || !line.includes('"type":"user"')) continue;
      try { if (JSON.parse(line).type === 'user') flush(); } catch (_) { /* not a message */ }
    }
  });
}

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map((m) => ({ ...m, ...(m.supportedEffortLevels ? { supportedEffortLevels: m.supportedEffortLevels.slice() } : {}) })) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, model: rowOf(picked).resolvedModel, effort: EFFORT } };
  }
  if (request.subtype !== 'set_model') return undefined;
  const args = String(request.model || 'default');
  picked = MODELS.some((m) => m.value === request.model) ? request.model : 'default';
  const row = rowOf(picked);
  const set = picked === 'default' ? row.resolvedModel : `${picked} (${row.resolvedModel})`;
  const said = `<local-command-stdout>Set model to \`${set}\`</local-command-stdout>`;
  const at = new Date().toISOString();
  const uuid = uuidOf();
  if (process.env.CLAUDE_SWITCH_RELOAD_LOG) {
    try { fs.appendFileSync(process.env.CLAUDE_SWITCH_RELOAD_LOG, `${JSON.stringify({ model: request.model })}\n`); } catch (_) { /* no log */ }
  }
  pending.push({ at, records: [
    { uuid: uuidOf(), isMeta: true, rowSource: 'harness', message: { role: 'user', content: CAVEAT } },
    { uuid: uuidOf(), rowSource: 'local', noCommandRan: true, message: { role: 'user', content: `<command-name>/model</command-name>\n            <command-message>model</command-message>\n            <command-args>${args}</command-args>` } },
    { uuid, rowSource: 'local', message: { role: 'user', content: said } },
  ] });
  process.stdout.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: said }, session_id: SESSION, parent_tool_use_id: null, uuid, timestamp: at,
    isReplay: true, local_command_run: { command: 'model', args } })}\n`);
  return { model: row.resolvedModel };
}

module.exports = { control, MODELS };
