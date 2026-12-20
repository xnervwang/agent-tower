// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations of test/vscode/chat/compare/user-side.js in the test corpus, one Codex conversation of each case
 * under the shape user-side-<case>: what the user typed, what came in while a turn ran, hooks, notices, compactions,
 * the context Codex adds, how turns end, review mode, a change of model, a fork and an old rollback, in both of
 * Codex's dialects (test/corpus/codex-user-side.js). They start in the corpus's first folder, dated two days before
 * the corpus's `now`, so that a window on that folder lists them with its other conversations.
 *
 * Their ids are the cases' with 'c0de' in place of their second group, so that the comparison tool, which writes the
 * same cases into a corpus's CODEX_HOME under their own ids, can tell them apart.
 *
 *   writeUserShapes({ home, folder, now })   writes them under CODEX_HOME `home`; [row], each a row of the corpus's
 *                                            conversations.jsonl as generate.js writes one, `file` an absolute path
 */
const fs = require('fs');
const path = require('path');
const { cases } = require('../vscode/chat/compare/user-side');

const CASE_IDS = /019b2a00-0000-/g;
const OWN = '019b2a00-c0de-';

/* Writes rollout `id`'s lines under `home` the way Codex lays out a rollout, in the dated folder of the first line and
   with the last line's time as the file's modified time, and returns the file's path. */
function writeRollout(home, id, lines) {
  const first = new Date(lines[0].timestamp);
  const day = path.join(home, 'sessions', String(first.getUTCFullYear()), String(first.getUTCMonth() + 1).padStart(2, '0'), String(first.getUTCDate()).padStart(2, '0'));
  fs.mkdirSync(day, { recursive: true });
  const file = path.join(day, `rollout-${first.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`);
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l).replace(CASE_IDS, OWN)).join('\n') + '\n');
  const last = new Date(lines[lines.length - 1].timestamp);
  fs.utimesSync(file, last, last);
  return file;
}

/* The first line of a rollout's first message, up to 200 characters, for the list's title. */
function firstWords(lines) {
  for (const l of lines) {
    const p = l.payload || {};
    if (l.type === 'event_msg' && p.type === 'user_message') return String(p.message || '').split('\n')[0].slice(0, 200);
    if (l.type === 'event_msg' && p.type === 'item_completed' && p.item && p.item.UserMessage) {
      const t = (p.item.UserMessage.content || []).find((c) => c && c.type === 'text');
      if (t) return String(t.text || '').split('\n')[0].slice(0, 200);
    }
  }
  return '';
}

function writeUserShapes({ home, folder, now }) {
  const rows = [];
  const written = new Set();
  for (const c of cases({ cwd: folder, now })) {
    for (const r of c.rollouts) {
      const id = r.id.replace(CASE_IDS, OWN);
      if (written.has(id)) continue;
      written.add(id);
      const file = writeRollout(home, id, r.lines);
      const at = (l) => Math.round(Date.parse(l.timestamp));
      rows.push({ key: `codex-user-side-${c.name}${r === c.rollouts[0] ? '' : `-${rows.length}`}`, agent: 'codex', shape: `user-side-${c.name}`, kind: 'user', id,
        parent: '', parentId: '', folder, title: firstWords(r.lines), titleFrom: 'first message', createdAt: at(r.lines[0]), updatedAt: at(r.lines[r.lines.length - 1]),
        archived: false, archivedAt: 0, file });
    }
  }
  return rows;
}

module.exports = { writeUserShapes, OWN };
