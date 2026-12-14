// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page commands /copy [N] and /export [file], as Claude Code's own: Claude Code's are commands of its terminal,
 * which the program does not run for a chat page.
 *   replies(items)               each turn's reply, oldest first: its text that is not narration between calls
 *   nthReply(items, n)           the n-th latest (1 for the latest), or ''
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

function exportPath(name, folder) {
  const n = String(name || '').trim().replace(/^["']|["']$/g, '');
  if (!n || !folder) return '';
  const file = path.isAbsolute(n) ? n : path.join(folder, n);
  return path.extname(file) ? file : `${file}.md`;
}

module.exports = { replies, nthReply, exportPath };
