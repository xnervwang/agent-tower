// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands and file changes of a Codex conversation that thread/read leaves out. An older Codex recorded each
 * only as the model's call and its output, and wrote no event of its start or end: a command as a `function_call` of
 * its shell tool (`shell`, `container.exec`, `shell_command` or `exec_command`) or a `local_shell_call`, with a
 * `function_call_output`; a file change as a call of its apply_patch tool (a `custom_tool_call` with a
 * `custom_tool_call_output`, or a `function_call` whose arguments hold the patch as `input`). A file change can also
 * be a shell-tool command that passes a patch to apply_patch (`apply_patch <patch>`, or a script
 * `apply_patch <<'EOF'`, the patch, then `EOF`, optionally after `cd <folder> &&`). The app-server builds a stored
 * turn's items from those events, so the turn it gives has the model's messages and none of the calls between them.
 * Codex's newer rollouts write each item of a turn as it completes (item_completed), with the call's id, which
 * thread/read gives: a turn with such a line for a call (any item but the user's message, the model's message and
 * reasoning) is left out here, as one still running has a call whose item is not written yet, and the replay
 * (mapper.js) skips any call whose id thread/read already gave. A newer Codex that rewrites an older rollout in its
 * own format, as it does when it resumes the conversation, adds item_completed lines for the messages and reasoning
 * alone and leaves the calls as they were: in a turn whose item_completed lines are only of those kinds, a call is
 * kept once its output is in the rollout and no item_completed line has its id, unless that output says Codex rejected
 * the call before it ran (automatic review's decline), for which a newer Codex keeps no item and its page draws no row.
 *
 *   callsOf(file)   rollout `file`'s calls of those kinds: a Map of turn id to [{ after, thought, item }] in the order
 *                   they ran. `item` is shaped like thread/read's items, so that a replay draws it the same way:
 *                   - a command: { type: 'commandExecution', id, command (the line as Codex hands it to the shell, its
 *                     words quoted where they need it), cwd, status ('completed', 'failed' for one that exited with
 *                     another code than 0, 'inProgress' for one that has no output in the rollout), aggregatedOutput,
 *                     exitCode, durationMs, startedAtMs, completedAtMs }, with exitCode, aggregatedOutput and
 *                     durationMs parsed from the output in whichever form that version of the tool wrote, null where
 *                     it gives none;
 *                   - a file change: { type: 'fileChange', id, changes: [{ path, kind: { type ('add', 'delete' or
 *                     'update'), move_path (null unless an update moves the file) }, diff }], status ('completed',
 *                     'failed' or 'declined' as read by patchStatusOf below, or 'inProgress' with no output in the
 *                     rollout),
 *                     startedAtMs, completedAtMs }: each file's path, and the one it is moved to,
 *                     resolved against the folder the call ran in when the patch gives a relative path; the diff of an
 *                     added file is its text, of an updated one the patch's hunks, which give no line numbers, and of a
 *                     deleted one empty. A call of apply_patch whose patch names no file is left out.
 *                   `after` is how many of the turn's assistant messages came before the
 *                   call and `thought` how many of its reasoning items came after the last of those, so that the replay
 *                   puts the call where it ran among the items thread/read gives (`segments`, on the turn's list, is
 *                   that count of reasoning items between each two messages, for the replay to tell whether
 *                   thread/read's items are the rollout's).
 *
 * The rollout is read only when Codex has not compressed it and it is at most MAX_BYTES, and only when it names one of
 * these calls at all; what was read is cached per file until the file changes.
 */
const fs = require('fs');
const { programDialect } = require('../../../chat/src/host/shell-calls');

const MAX_BYTES = 64 << 20;
const FILES_KEPT = 8;
const OUTPUT_MAX = 200000;
const WORTH = /"(?:response_item|turn_context|task_started|item_completed)"/;
const NAMED = /"(?:shell|container\.exec|shell_command|exec_command|local_shell_call|apply_patch)"/;
const SHELL_TOOLS = new Set(['shell', 'container.exec', 'shell_command', 'exec_command']);
/* The item_completed kinds that a newer Codex's rewrite of an older rollout writes: none of them is a call. */
const SAID = new Set(['usermessage', 'agentmessage', 'reasoning']);
/* The output of a call Codex rejected before running it. */
const REJECTED = /\bCreateProcess \{ message: "Rejected\(/;

function rolloutFile(file) {
  if (typeof file !== 'string' || !file || /\.zst$/.test(file)) return '';
  try { return fs.statSync(file).isFile() ? file : ''; } catch (_) { return ''; }
}

/* A command word quoted for a POSIX shell: left bare when it holds only characters the shell takes literally, else in
   single quotes. */
const quoted = (w) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, "'\\''")}'`);
const lineOf = (command) => (Array.isArray(command) ? command.map((w) => quoted(String(w))).join(' ') : typeof command === 'string' ? command : '');

const parsed = (v) => {
  if (v && typeof v === 'object') return v;
  try { const o = JSON.parse(String(v || '')); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
};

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

/* Reads a call's output into { output, exitCode, durationMs }. The shell tool of the oldest versions wrote JSON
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

/* A path a patch names, in folder `cwd` when it is relative, as Codex applies it there. */
const ABSOLUTE = /^(?:[A-Za-z]:)?[\\/]/;
function pathIn(cwd, name) {
  const p = String(name || '').trim();
  if (!p || ABSOLUTE.test(p) || !cwd) return p;
  const sep = cwd.includes('\\') && !cwd.includes('/') ? '\\' : '/';
  return `${cwd.replace(/[\\/]+$/, '')}${sep}${p.replace(/^\.[\\/]/, '')}`;
}

/* The diff thread/read would give for one file of a patch (the header above), each hunk after an "@@" line. */
function diffOf(type, body) {
  const lines = [...body];
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  if (type === 'delete') return '';
  if (type === 'add') return lines.length ? `${lines.map((l) => (l.startsWith('+') ? l.slice(1) : l)).join('\n')}\n` : '';
  const out = [];
  for (const l of lines) {
    if (l.startsWith('@@')) { out.push(l); continue; }
    if (!out.length) out.push('@@');
    out.push(/^[ +-]/.test(l) ? l : ` ${l}`);
  }
  return out.length ? `${out.join('\n')}\n` : '';
}

/* The `changes` of a thread/read file change, built from a patch's files: [{ path, kind, diff }]. */
function changesOf(patch, cwd) {
  const files = [];
  let cur = null;
  for (const line of String(patch || '').replace(/\r\n?/g, '\n').split('\n')) {
    let m;
    if ((m = /^\*\*\* (Add|Delete|Update) File: (.+)$/.exec(line))) {
      const type = m[1].toLowerCase();
      cur = { path: pathIn(cwd, m[2]), kind: type === 'update' ? { type, move_path: null } : { type }, body: [] };
      files.push(cur);
      continue;
    }
    if (/^\*\*\* (?:Begin Patch|End Patch|End of File)\s*$/.test(line) || /^\*\*\* Environment ID:/.test(line) || !cur) continue;
    if ((m = /^\*\*\* Move to: (.+)$/.exec(line))) { if (cur.kind.type === 'update') cur.kind.move_path = pathIn(cwd, m[1]); continue; }
    cur.body.push(line);
  }
  return files.filter((f) => f.path).map((f) => ({ path: f.path, kind: f.kind, diff: diffOf(f.kind.type, f.body) }));
}

/* The patch, and the folder the command first changes to, for the words `apply_patch <patch>`, a heredoc script that
   feeds the patch to apply_patch, or a shell's `-c` or `-lc` running that script, or PowerShell's -Command, whose script
   Codex reads the same heredoc out of; null for any other command. Codex reads the script only out of the shapes
   maybe_parse_apply_patch() in its apply-patch crate takes (classify_shell(), can_skip_flag()): three words, the shell,
   its option and the script, or PowerShell with -NoProfile before -Command; -Command and -NoProfile in any case.
   PowerShell started with -c, -NoLogo or another option runs the script itself, so its call is a plain command. */
const HEREDOC = /^\s*(?:cd\s+('[^']*'|"[^"]*"|[^\s'"&;|]+)\s*&&\s*)?(?:apply_patch|applypatch)\s*<<-?\s*(['"]?)([A-Za-z_][\w-]*)\2[ \t]*\n([\s\S]*?)\n\3\s*$/;
function patchOfCommand(command) {
  if (Array.isArray(command)) {
    const words = command.map(String);
    if (words.length === 2 && /^(?:apply_patch|applypatch)$/.test(words[0])) return { patch: words[1], dir: '' };
    if (words.length === 3 && /(?:^|[\\/])(?:ba|z)?sh$/.test(words[0]) && /^-l?c$/.test(words[1])) return patchOfCommand(words[2]);
    const ps = programDialect(words[0]) === 'powershell' && /^-command$/i.test(words[words.length - 2] || '')
      && (words.length === 3 || (words.length === 4 && /^-noprofile$/i.test(words[1])));
    return ps ? patchOfCommand(words[words.length - 1]) : null;
  }
  const m = typeof command === 'string' ? HEREDOC.exec(command) : null;
  return m ? { patch: m[4], dir: m[1] ? m[1].replace(/^(['"])([\s\S]*)\1$/, '$2') : '' } : null;
}

/* The files an apply_patch call changes, in the turn's folder `cwd`: { id, changes }, or null for a call that changes
   no file. A shell command that passes apply_patch something other than a patch counts as a plain command
   (callOf). */
function patchCallOf(p, cwd) {
  if ((p.type === 'custom_tool_call' || p.type === 'function_call') && !p.namespace && p.name === 'apply_patch') {
    const patch = p.type === 'custom_tool_call' ? p.input : (parsed(p.arguments) || {}).input;
    return { id: String(p.call_id || ''), changes: typeof patch === 'string' ? changesOf(patch, cwd) : [] };
  }
  let ran = null;
  let at = cwd;
  if (p.type === 'local_shell_call') {
    const a = p.action && typeof p.action === 'object' ? p.action : {};
    ran = patchOfCommand(a.command);
    if (typeof a.working_directory === 'string' && a.working_directory) at = a.working_directory;
  } else if (p.type === 'function_call' && !p.namespace && SHELL_TOOLS.has(p.name)) {
    const args = parsed(p.arguments) || {};
    ran = patchOfCommand(p.name === 'exec_command' ? args.cmd : args.command);
    if (typeof args.workdir === 'string' && args.workdir) at = args.workdir;
  }
  if (!ran || !/^\s*\*\*\* Begin Patch/.test(ran.patch)) return null;
  const changes = changesOf(ran.patch, ran.dir ? pathIn(at, ran.dir) : at);
  return changes.length ? { id: String(p.call_id || p.id || ''), changes } : null;
}

/* What became of a patch, from its call's output: 'declined' when the user turned it down; otherwise 'completed' for
   an exit code of 0 or, with no exit code, for Codex's list of updated files, and 'failed' for anything else. */
function patchStatusOf(raw) {
  const out = outputOf(raw);
  if (/^patch rejected\b|\brejected by user\b/im.test(out.output)) return 'declined';
  if (out.exitCode != null) return out.exitCode === 0 ? 'completed' : 'failed';
  return /^Success\. Updated the following files:/m.test(out.output) ? 'completed' : 'failed';
}

const read = new Map();
function callsOf(file) {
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
    /* Turns with an item_completed line for a call; turns with item_completed lines for messages and reasoning alone;
       the ids those lines give; the calls whose output was read, and those of them Codex rejected before running. */
    const itemized = new Set();
    const rewritten = new Set();
    const given = new Set();
    const answered = new Set();
    const rejected = new Set();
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
      if (row.type === 'event_msg' && p.type === 'item_completed') {
        const done = p.item && typeof p.item === 'object' ? p.item : {};
        (SAID.has(String(done.type || '').toLowerCase()) ? rewritten : itemized).add(String(p.turn_id || current));
        if (done.id != null && done.id !== '') given.add(String(done.id));
        continue;
      }
      if (row.type !== 'response_item') continue;
      const meta = p.internal_chat_message_metadata_passthrough;
      const t = String((meta && meta.turn_id) || current);
      if (!t) continue;
      const at = Date.parse(row.timestamp) || 0;
      if (p.type === 'message' && p.role === 'assistant') { of(t).segments.push(0); continue; }
      if (p.type === 'reasoning') { const s = of(t).segments; s[s.length - 1]++; continue; }
      if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
        const c = calls.get(String(p.call_id || ''));
        if (!c) continue;
        calls.delete(String(p.call_id));
        answered.add(String(p.call_id));
        if (REJECTED.test(typeof p.output === 'string' ? p.output : JSON.stringify(p.output || ''))) rejected.add(String(p.call_id));
        const it = c.item;
        it.completedAtMs = at || null;
        if (it.type === 'fileChange') { it.status = patchStatusOf(p.output); continue; }
        const out = outputOf(p.output);
        it.aggregatedOutput = out.output.length > OUTPUT_MAX ? `${out.output.slice(0, OUTPUT_MAX)}…` : out.output;
        it.exitCode = out.exitCode;
        it.durationMs = out.durationMs != null ? out.durationMs : it.startedAtMs && at >= it.startedAtMs ? at - it.startedAtMs : null;
        it.status = out.exitCode != null && out.exitCode !== 0 ? 'failed' : 'completed';
        continue;
      }
      const patch = patchCallOf(p, cwd);
      const call = patch ? null : callOf(p);
      const id = patch ? patch.id : call ? call.id : '';
      if (!id || (patch && !patch.changes.length)) continue;
      const list = of(t);
      const item = patch ? { type: 'fileChange', id, changes: patch.changes, status: 'inProgress', startedAtMs: at || null, completedAtMs: null }
        : { type: 'commandExecution', id, command: call.command, cwd: call.cwd || cwd, status: 'inProgress', aggregatedOutput: null, exitCode: null,
          durationMs: null, startedAtMs: at || null, completedAtMs: null };
      list.push({ after: list.segments.length - 1, thought: list.segments[list.segments.length - 1], item });
      calls.set(id, { item });
    }
    for (const [t, v] of [...turns]) {
      const kept = itemized.has(t) ? [] : rewritten.has(t)
        ? Object.assign(v.filter((c) => answered.has(c.item.id) && !given.has(c.item.id) && !rejected.has(c.item.id)), { segments: v.segments }) : v;
      if (kept.length) turns.set(t, kept);
      else turns.delete(t);
    }
  }
  read.delete(f);
  read.set(f, { key, turns });
  while (read.size > FILES_KEPT) read.delete(read.keys().next().value);
  return turns;
}

module.exports = { callsOf, outputOf, lineOf, changesOf, patchStatusOf };
