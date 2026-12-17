// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page commands /copy [N] and /export [file], as Claude Code's own: Claude Code's are commands of its terminal,
 * which the program does not run for a chat page.
 *   replies(items)               each turn's reply, oldest first: its text that is not narration between calls
 *   nthReply(items, n)           the n-th latest (1 for the latest), or ''
 *   copiedLine(notice)           the grey line /copy leaves in a Claude Code conversation's log, an `other` event
 *   copyPick(items, arg, { perMessage })  what /copy [N] copies and says, as Claude Code's: { text, notice } or
 *                                { notice }; `perMessage` counts each reply text by itself, as Claude Code counts its
 *                                messages (the latest 20), else each turn's reply
 *   exportPath(name, folder)     the file /export writes: `name` in `folder`, `.md` added when it has no extension;
 *                                '' without a name or a folder
 */
const path = require('path');

function replies(items) {
  const byTurn = new Map();
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || it.kind !== 'text' || it.phase === 'commentary' || it.quiet || !String(it.text || '').trim()) continue;
    const key = it.turn == null ? `i${it.id}` : String(it.turn);
    if (!byTurn.has(key)) byTurn.set(key, []);
    byTurn.get(key).push(String(it.text).trim());
  }
  return [...byTurn.values()].map((parts) => parts.join('\n\n'));
}

function nthReply(items, n) {
  const list = replies(items);
  const k = Math.max(1, Math.floor(Number(n) || 1));
  return list.length >= k ? list[list.length - k] : '';
}

const COPY_MAX = 20;
function copyPick(items, arg, { perMessage = false } = {}) {
  const all = perMessage ? (Array.isArray(items) ? items : []).filter((it) => it && it.kind === 'text' && it.phase !== 'commentary' && !it.quiet && String(it.text || '').trim())
    .map((it) => String(it.text).trim()) : replies(items);
  const list = all.slice(-COPY_MAX).reverse();
  if (!list.length) return { notice: 'No assistant message to copy' };
  const a = String(arg == null ? '' : arg).trim();
  let k = 1;
  if (a) {
    const n = Number(a);
    if (!Number.isInteger(n) || n < 1) return { notice: `Usage: /copy [N] where N is 1 (latest), 2, 3, \u2026 Got: ${a}` };
    if (n > list.length) return { notice: `Only ${list.length} assistant ${list.length === 1 ? 'message' : 'messages'} available to copy` };
    k = n;
  }
  const text = list[k - 1];
  const lines = text.split('\n').length;
  return { text, notice: `Copied to clipboard (${text.length} characters, ${lines} ${lines === 1 ? 'line' : 'lines'})` };
}

/* The line /copy leaves in a Claude Code conversation's log, as the panel leaves one each time: the event of a command
   the program ran itself (kind 'localCommand', drawn as a grey line), saying `notice`, marked `panelNote` as a note the
   panel writes itself, which its new look draws with a dash and no time. Each has an id of its own. */
let copiedSeq = 0;
function copiedLine(notice, at = Date.now()) {
  const text = String(notice || '').slice(0, 300);
  return { type: 'other', kind: 'localCommand', id: `copied-${at}-${++copiedSeq}`, title: text, text, status: 'done', at, panelNote: true };
}

function exportPath(name, folder) {
  const n = String(name || '').trim().replace(/^["']|["']$/g, '');
  if (!n || !folder) return '';
  const file = path.isAbsolute(n) ? n : path.join(folder, n);
  return path.extname(file) ? file : `${file}.md`;
}

module.exports = { replies, nthReply, copyPick, copiedLine, exportPath };
