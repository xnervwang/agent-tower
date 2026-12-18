// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands of a Codex conversation that thread/read leaves out. An older Codex recorded a command only as the
 * model's call and its output, a `function_call` of its shell tool (`shell`, `container.exec`, `shell_command` or
 * `exec_command`) or a `local_shell_call`, with a `function_call_output`, and wrote no event of the command's start or
 * end; the app-server builds a stored turn's items from those events, so the turn it gives has the model's messages
 * and none of the commands between them. Codex's newer rollouts write each item of a turn as it completes
 * (item_completed), a command's with the call's id, which thread/read gives: a turn with any such line is left out
 * here, as one still running has a command whose item is not written yet, and a call whose id thread/read gave is
 * left out by the replay (mapper.js).
 *
 *   commandsOf(file)   rollout `file`'s commands of that kind: a Map of turn id to [{ after, thought, item }] in the
 *                      order they ran. `item` is the command as thread/read gives a command's item, so that a replay
 *                      draws it as it draws one of those: { type: 'commandExecution', id (the call's id), command (the
 *                      line as Codex hands it to the shell, its words quoted where they need it), cwd, status
 *                      ('completed', 'failed' for one that exited with another code than 0, 'inProgress' for one that
 *                      has no output in the rollout), aggregatedOutput, exitCode, durationMs, startedAtMs,
 *                      completedAtMs }, the exit code, output and duration read from the output as each version of
 *                      the tool wrote it, null where it gives none. `after` is how many of the model's messages of the
 *                      turn (its assistant messages) came before the call and `thought` how many of its reasoning items
 *                      came after the last of those, so that the replay puts the command where it ran among the items
 *                      thread/read gives (`segments`, on the turn's list, is that count of reasoning items between each
 *                      two messages, for the replay to tell whether thread/read's items are the rollout's).
 *
 * The rollout is read only when Codex has not compressed it and it is at most MAX_BYTES, and only when it names one of
 * these calls at all; its reading is kept by file until the file changes.
 */
const fs = require('fs');

const MAX_BYTES = 64 << 20;
const FILES_KEPT = 8;
const OUTPUT_MAX = 200000;
const WORTH = /"(?:response_item|turn_context|task_started|item_completed)"/;
const NAMED = /"(?:shell|container\.exec|shell_command|exec_command|local_shell_call)"/;
const SHELL_TOOLS = new Set(['shell', 'container.exec', 'shell_command', 'exec_command']);

function rolloutFile(file) {
  if (typeof file !== 'string' || !file || /\.zst$/.test(file)) return '';
  try { return fs.statSync(file).isFile() ? file : ''; } catch (_) { return ''; }
}

/* A word of a command as a POSIX shell takes it back: as it is when it holds only characters no shell reads, else in
   single quotes. */
const quoted = (w) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, "'\\''")}'`);
const lineOf = (command) => (Array.isArray(command) ? command.map((w) => quoted(String(w))).join(' ') : typeof command === 'string' ? command : '');

const parsed = (v) => {
  if (v && typeof v === 'object') return v;
  try { const o = JSON.parse(String(v || '')); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
};

/* The command a call ran and its folder, or null for a call that is none of these. */
function callOf(p) {
  if (p.type === 'local_shell_call') {
    const a = p.action && typeof p.action === 'object' ? p.action : {};
    const command = lineOf(a.command);
    return command ? { id: String(p.call_id || p.id || ''), command, cwd: typeof a.working_directory === 'string' ? a.working_directory : '' } : null;
  }
  if (p.type !== 'function_call' || p.namespace || !SHELL_TOOLS.has(p.name)) return null;
  const args = parsed(p.arguments) || {};
  const command = lineOf(p.name === 'exec_command' ? args.cmd : args.command);
  const cwd = typeof args.workdir === 'string' ? args.workdir : '';
  return command ? { id: String(p.call_id || ''), command, cwd } : null;
}

/* What a call's output says: { output, exitCode, durationMs }. The shell tool of the oldest versions wrote JSON
   ({ output, metadata: { exit_code, duration_seconds } }); later ones a few lines before the output ("Exit code: 0",
   "Wall time: 0.1 seconds", "Process exited with code 0", then "Output:"). */
function outputOf(raw) {
  const text = raw && typeof raw === 'object' && typeof raw.content === 'string' ? raw.content : typeof raw === 'string' ? raw : '';
  const o = parsed(text);
  if (o && typeof o.output === 'string') {
    const m = o.metadata && typeof o.metadata === 'object' ? o.metadata : {};
    const secs = Number(m.duration_seconds);
    return { output: o.output, exitCode: Number.isInteger(m.exit_code) ? m.exit_code : null, durationMs: Number.isFinite(secs) && secs >= 0 ? Math.round(secs * 1000) : null };
  }
  const at = text.search(/^Output:\n/m);
  const head = at >= 0 ? text.slice(0, at) : '';
  const code = /^(?:Exit code:|Process exited with code) (-?\d+)\s*$/m.exec(head);
  const wall = /^Wall time: ([\d.]+) seconds?\s*$/m.exec(head);
  return { output: at >= 0 ? text.slice(at + 'Output:\n'.length) : text, exitCode: code ? Number(code[1]) : null,
    durationMs: wall && Number.isFinite(Number(wall[1])) ? Math.round(Number(wall[1]) * 1000) : null };
}

const read = new Map();
function commandsOf(file) {
  const none = new Map();
  const f = rolloutFile(file);
  if (!f) return none;
  let st;
  try { st = fs.statSync(f); } catch (_) { return none; }
  if (st.size > MAX_BYTES) return none;
  const key = `${st.size}:${st.mtimeMs}`;
  const have = read.get(f);
  if (have && have.key === key) return have.turns;
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch (_) { return none; }
  const turns = new Map();
  if (NAMED.test(text)) {
    const of = (t) => {
      if (!turns.has(t)) turns.set(t, Object.assign([], { segments: [0] }));
      return turns.get(t);
    };
    const calls = new Map();
    const itemized = new Set();
    let current = '';
    let cwd = '';
    for (const line of text.split('\n')) {
      if (!WORTH.test(line)) continue;
      let row;
      try { row = JSON.parse(line); } catch (_) { continue; }
      const p = row && row.payload && typeof row.payload === 'object' ? row.payload : null;
      if (!p) continue;
      if ((row.type === 'turn_context' || (row.type === 'event_msg' && p.type === 'task_started')) && p.turn_id) {
        current = String(p.turn_id);
        if (row.type === 'turn_context' && typeof p.cwd === 'string') cwd = p.cwd;
        continue;
      }
      if (row.type === 'event_msg' && p.type === 'item_completed') { itemized.add(String(p.turn_id || current)); continue; }
      if (row.type !== 'response_item') continue;
      const meta = p.internal_chat_message_metadata_passthrough;
      const t = String((meta && meta.turn_id) || current);
      if (!t) continue;
      const at = Date.parse(row.timestamp) || 0;
      if (p.type === 'message' && p.role === 'assistant') { of(t).segments.push(0); continue; }
      if (p.type === 'reasoning') { const s = of(t).segments; s[s.length - 1]++; continue; }
      if (p.type === 'function_call_output') {
        const c = calls.get(String(p.call_id || ''));
        if (!c) continue;
        calls.delete(String(p.call_id));
        const out = outputOf(p.output);
        const it = c.item;
        it.aggregatedOutput = out.output.length > OUTPUT_MAX ? `${out.output.slice(0, OUTPUT_MAX)}…` : out.output;
        it.exitCode = out.exitCode;
        it.completedAtMs = at || null;
        it.durationMs = out.durationMs != null ? out.durationMs : it.startedAtMs && at >= it.startedAtMs ? at - it.startedAtMs : null;
        it.status = out.exitCode != null && out.exitCode !== 0 ? 'failed' : 'completed';
        continue;
      }
      const call = callOf(p);
      if (!call || !call.id) continue;
      const list = of(t);
      const item = { type: 'commandExecution', id: call.id, command: call.command, cwd: call.cwd || cwd, status: 'inProgress', aggregatedOutput: null, exitCode: null,
        durationMs: null, startedAtMs: at || null, completedAtMs: null };
      list.push({ after: list.segments.length - 1, thought: list.segments[list.segments.length - 1], item });
      calls.set(call.id, { item });
    }
    for (const [t, v] of [...turns]) if (!v.length || itemized.has(t)) turns.delete(t);
  }
  read.delete(f);
  read.set(f, { key, turns });
  while (read.size > FILES_KEPT) read.delete(read.keys().next().value);
  return turns;
}

module.exports = { commandsOf, outputOf, lineOf };
