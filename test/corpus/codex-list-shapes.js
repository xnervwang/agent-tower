// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex conversations in the shapes that the Codex rows of the conversation list depend on, written as rollouts
 * (Codex's own transcript format: a session_meta line, then a user message and a reply) into a Codex home, for the
 * window step corpus-cx-list (test/vscode/chat/lib/corpus-cx-list.js). All made up, and the same for the same arguments:
 *
 *   many      `many` conversations of the first folder, newer than the sub-agents, so that the list reads the newest
 *             SYNC_READS of them before it answers and the others after it (src/engines/codex/session-list.js)
 *   held      the oldest of `many` past SYNC_READS, which the list reads after it answers
 *   other     `other` conversations of the second folder, the newest of all but `newest`, so that Codex gives them with
 *             the newest conversations of the machine to a window of the first folder
 *   newest    `newest` conversations of the first folder, a second apart, the last of them ending a second before
 *             `newestAt`: written just before a window opens, they are the newest of the machine, so that the top of
 *             the window's list is Codex rows whatever else the folder holds
 *   parent, kid      a conversation of the first folder and a sub-agent it spawned
 *   orphan    a sub-agent of the first folder whose parent's conversation is not written
 *
 * write({ codexHome, folders: [first, second], many, other, syncReads, start, otherAt, newest, newestAt }) returns the
 * ids of what it writes, the first folder's conversations but `newest` dated from `start` and the second folder's from
 * `otherAt` (by default after the first folder's last);
 * orphan({ codexHome, folder, at }) writes one such orphan in `folder` for generate.js (the shape subagent-orphan of its
 * manifest).
 * Each file's modification time is the time of its last line, as Codex leaves it.
 */
const fs = require('fs');
const path = require('path');

const MINUTE = 60000;
/* Ids as Codex makes them (version 7 UUIDs), numbered: `kind` 1 for `many`, 2 for `other`, 3 for `parent`, `kid`,
   `orphan` and the orphan's missing parent, 4 for the orphan of generate.js, 5 for `newest`. */
const idOf = (kind, n) => `019c${String(kind).padStart(4, '0')}-0000-7000-8000-${String(n).padStart(12, '0')}`;

function rollout(codexHome, { id, cwd, at, source, words }) {
  const d = new Date(at);
  const day = d.toISOString().slice(0, 10).split('-');
  const dir = path.join(codexHome, 'sessions', ...day);
  fs.mkdirSync(dir, { recursive: true });
  const ts = d.toISOString();
  const end = new Date(at + 30000).toISOString();
  const lines = [
    { timestamp: ts, type: 'session_meta', payload: { id, timestamp: ts, cwd, originator: 'codex_vscode', cli_version: '0.179.0', source, model_provider: 'openai' } },
    { timestamp: ts, type: 'event_msg', payload: { type: 'user_message', message: words, images: [] } },
    { timestamp: ts, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: words }] } },
    { timestamp: end, type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done.' }] } },
    { timestamp: end, type: 'event_msg', payload: { type: 'agent_message', message: 'Done.' } },
  ];
  const file = path.join(dir, `rollout-${ts.slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`);
  fs.writeFileSync(file, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
  fs.utimesSync(file, new Date(at + 30000), new Date(at + 30000));
  return file;
}

const spawned = (parent, nickname) => ({ subagent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_nickname: nickname, agent_role: null } } });

function write({ codexHome, folders, many = 60, other = 30, syncReads = 50, start = Date.UTC(2026, 11, 1, 9), otherAt = start + (101 + many) * MINUTE,
  newest = 0, newestAt = Date.now() }) {
  const [first, second] = folders;
  const out = { many: [], held: [], other: [], newest: [], parent: idOf(3, 1), kid: idOf(3, 2), orphan: idOf(3, 3), missingParent: idOf(3, 9) };
  /* The sub-agents and their conversation, older than `many`. */
  rollout(codexHome, { id: out.parent, cwd: first, at: start, source: 'vscode', words: 'Split the parser into two passes.' });
  rollout(codexHome, { id: out.kid, cwd: first, at: start + MINUTE, source: spawned(out.parent, 'Kepler'), words: 'Write the first pass.' });
  rollout(codexHome, { id: out.orphan, cwd: first, at: start + 2 * MINUTE, source: spawned(out.missingParent, 'Hubble'), words: 'Write the tests of the lexer.' });
  for (let n = 1; n <= many; n++) {
    const id = idOf(1, n);
    rollout(codexHome, { id, cwd: first, at: start + (10 + n) * MINUTE, source: 'vscode', words: `Look into issue ${n} of the first folder.` });
    out.many.push(id);
  }
  out.held = out.many.slice(0, Math.max(0, many - syncReads));
  for (let n = 1; n <= other; n++) {
    const id = idOf(2, n);
    rollout(codexHome, { id, cwd: second, at: otherAt + (n - 1) * MINUTE, source: 'vscode', words: `Look into issue ${n} of the second folder.` });
    out.other.push(id);
  }
  /* A rollout ends 30 s after it starts (rollout()). */
  for (let n = 1; n <= newest; n++) {
    const id = idOf(5, n);
    rollout(codexHome, { id, cwd: first, at: newestAt - 31000 - (newest - n) * 1000, source: 'vscode', words: `Sort the newest notes, part ${n}.` });
    out.newest.push(id);
  }
  return out;
}

function orphan({ codexHome, folder, at }) {
  const id = idOf(4, 1);
  rollout(codexHome, { id, cwd: folder, at, source: spawned(idOf(4, 9), 'Galileo'), words: 'Measure how long the parser takes.' });
  return id;
}

module.exports = { write, orphan, idOf };
