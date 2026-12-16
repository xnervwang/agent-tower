// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t7-bg-reload]`, for a turn that goes on
 * while the window reloads with agentTower.chat.runInBackground off. The model calls Bash for a slow check, and the
 * program keeps the records Claude Code 2.1.346 keeps for its turn: its transcript (projects/<project>/<session
 * id>.jsonl in the Claude Code folder) and its session record (sessions/<pid>.json); it then writes RELOAD.ready beside
 * the gates. A window that reloads closes the program's input and no longer reads its output, so from then on the
 * program writes only to its transcript, as Claude Code does: once the step opens gate RELOAD.go, the call's result and
 * the last reply; once it opens RELOAD.exit, the program takes its session record away and exits, which ends the turn.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');
const { projectName } = require(path.join(__dirname, '..', '..', '..', '..', '..', 'src', 'engines', 'claude', 'sessions.js'));

const RELOAD = Object.freeze({
  opening: 'I will run the slow check.',
  command: 'sleep 30; echo T7-RELOAD-SHELL',
  description: 'Run the slow check',
  output: 'T7-RELOAD-SHELL',
  closing: 'The slow check passed.',
  ready: 'reload-ready',
  go: 'reload-go',
  exit: 'reload-exit',
});

/* The start time of this process as /proc gives it, which Claude Code's session record keeps; '' elsewhere. */
function procStart() {
  try { const st = fs.readFileSync('/proc/self/stat', 'utf8'); return st.slice(st.lastIndexOf(')') + 2).split(' ')[19] || ''; } catch (_) { return ''; }
}

async function play(ctx, words) {
  /* Once the window that read the program's output has gone, writing there fails; the program goes on all the same. */
  process.stdout.on('error', () => {});
  const sid = ctx.base().session_id;
  const toolId = ctx.id('toolu');
  const dir = path.join(kit.claudeHome(), 'projects', projectName(ctx.cwd));
  fs.mkdirSync(dir, { recursive: true });
  const transcript = path.join(dir, `${sid}.jsonl`);
  let last = null;
  let n = 0;
  /* One record of the transcript, after the one before it. The ids are made up. */
  const rec = (o) => {
    const uuid = `7e57a000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    fs.appendFileSync(transcript, `${JSON.stringify({ parentUuid: last, isSidechain: false, cwd: ctx.cwd, sessionId: sid, version: '2.1.346',
      timestamp: new Date().toISOString(), uuid, ...o })}\n`);
    last = uuid;
  };
  const reply = (id, stop, content) => rec({ type: 'assistant', message: { id, role: 'assistant', model: ctx.model, stop_reason: stop, usage: ctx.usage, content } });

  rec({ type: 'user', message: { role: 'user', content: `[turn:t7-bg-reload] ${words}`.trim() }, origin: { kind: 'human' } });
  const call = [{ type: 'text', text: RELOAD.opening }, { type: 'tool_use', id: toolId, name: 'Bash', input: { command: RELOAD.command, description: RELOAD.description } }];
  ctx.answer(call, 'tool_use');
  reply('msg_t7_reload_call', 'tool_use', call);
  const sessions = path.join(kit.claudeHome(), 'sessions');
  fs.mkdirSync(sessions, { recursive: true });
  const record = path.join(sessions, `${process.pid}.json`);
  fs.writeFileSync(record, JSON.stringify({ pid: process.pid, sessionId: sid, cwd: ctx.cwd, startedAt: Date.now(), procStart: procStart(), kind: 'interactive',
    entrypoint: 'sdk-cli', status: 'busy' }));
  fs.writeFileSync(kit.fileOf(RELOAD.ready), String(process.pid));

  await kit.gate(RELOAD.go);
  rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: RELOAD.output, is_error: false }] },
    toolUseResult: { stdout: RELOAD.output, stderr: '', interrupted: false } });
  reply('msg_t7_reload_reply', 'end_turn', [{ type: 'text', text: RELOAD.closing }]);
  await kit.gate(RELOAD.exit);
  try { fs.unlinkSync(record); } catch (_) { /* gone */ }
  process.exit(0);
}

module.exports = { play, RELOAD };
