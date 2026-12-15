// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two sides of the diff Open diff opens for an edit or a write a call made (its row in the log, as Claude Code's
 * panel has it), from the call's input (`item.input`, the JSON view-model.js keeps) and the file as it is now:
 *   - an edit whose new text is in the file once per piece: the whole file before and after it (`whole`);
 *   - else the changed parts alone: the old pieces against the new ones, one piece after another;
 *   - a write: nothing against what it wrote;
 *   - an input cut short or not JSON: the parts its change rows (`item.change`) show.
 * Null for a row that changed nothing that can be shown.
 */
const PIECE_GAP = '\n…\n';

function piecesOf(input) {
  const pick = (o, keys) => { for (const k of keys) if (typeof o[k] === 'string') return o[k]; return undefined; };
  const one = (o) => {
    const before = pick(o, ['oldString', 'old_string', 'old_str']);
    const after = pick(o, ['newString', 'new_string', 'new_str']);
    return before !== undefined && after !== undefined ? { before, after } : null;
  };
  const single = one(input);
  if (single) return [single];
  return Array.isArray(input.edits) ? input.edits.filter((e) => e && typeof e === 'object').map(one).filter(Boolean) : [];
}

/* The file before an edit's pieces were made, from `now` that has them made; null when a piece's new text is not
   there exactly once. */
function wholeBefore(now, pieces) {
  let text = now;
  for (const p of [...pieces].reverse()) {
    if (!p.after) return null;
    const at = text.indexOf(p.after);
    if (at < 0 || text.indexOf(p.after, at + 1) >= 0) return null;
    text = text.slice(0, at) + p.before + text.slice(at + p.after.length);
  }
  return text;
}

function toolDiffSides(item, now) {
  if (!item || item.kind !== 'tool') return null;
  let input = null;
  try { input = JSON.parse(String(item.input || '')); } catch (_) { input = null; }
  if (input && typeof input === 'object') {
    const pieces = piecesOf(input);
    if (pieces.length) {
      const before = typeof now === 'string' ? wholeBefore(now, pieces) : null;
      if (before !== null) return { before, after: now, whole: true };
      return { before: pieces.map((p) => p.before).join(PIECE_GAP), after: pieces.map((p) => p.after).join(PIECE_GAP), whole: false };
    }
    if (typeof input.content === 'string' && /write|create/i.test(String(item.name || ''))) return { before: '', after: input.content, whole: true };
  }
  const rows = item.change && Array.isArray(item.change.rows) ? item.change.rows : [];
  if (!rows.length || (item.change.kind !== 'edit' && item.change.kind !== 'write')) return null;
  const side = (keep) => rows.filter((r) => r.k === '~' || r.k === ' ' || r.k === keep).map((r) => (r.k === '~' ? '…' : String(r.t || ''))).join('\n');
  return { before: item.change.kind === 'write' ? '' : side('-'), after: side('+'), whole: false };
}

module.exports = { toolDiffSides };
