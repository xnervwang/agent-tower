// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two sides of the diff Open diff opens for an edit or a write a call made (its row in the log, as Claude Code's
 * panel has it), from the call's input (`item.input`, the JSON view-model.js keeps) and the file as it is now:
 *   - an edit whose new text is in the file once per piece: the whole file before and after it (`whole`);
 *   - else the changed parts alone: the old pieces against the new ones, one piece after another;
 *   - a write: the file as it was against what it wrote (writeSides()), what it wrote being the text Claude Code's
 *     account of the call gives (`display.patch.written`), as Claude Code's panel opens it, else the call's input;
 *   - an input cut short or not JSON: the parts its change rows (`item.change`) show.
 * A call whose permission request still waits (`item.permissionItem`) has changed nothing yet, so the file as it is now
 * says nothing of what it was: its diff is that of the request (waitingSides()). Nor has one that ended in an error,
 * declined or failed: its diff is what it asked to change, as Claude Code's panel opens that of an edit that failed.
 * Null for a row that changed nothing that can be shown.
 */
const PIECE_GAP = '\n…\n';
const WRITES = /write|create/i;
/* How long a row's text is at most before it is cut and ends with an ellipsis (view-model.js DIFF_LINE); a row of a
   Claude Code page's change instead counts what it left out in `gone`. */
const CUT_AT = 400;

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

/*
 * The file before a write that left it as `after`, from the rows of the write's change numbered as in the file: the
 * hunks of Claude Code's account of the call (`display.patch`), or the whole texts of the request that asked for it.
 * The lines between the rows are those of `after`. Null unless the rows account for the whole change: none left out
 * (`more`), none cut short (an ellipsis after CUT_AT characters, or `gone`), each numbered, and those of `after` the same
 * as its lines there. The file is taken to end
 * in a line end where `after` does, and to have CRLF line ends where all of `after`'s are.
 */
function beforeWrite(after, change) {
  const rows = change && Array.isArray(change.rows) ? change.rows : [];
  if (!rows.length || change.more > 0 || !rows.some((r) => r.k === '-' || r.k === '+')) return null;
  const ends = after.endsWith('\n');
  const lines = after ? after.split('\n') : [];
  if (ends) lines.pop();
  const ended = ends ? lines : lines.slice(0, -1);
  const crlf = ended.length > 0 && ended.every((l) => l.endsWith('\r'));
  const bare = (t) => String(t).replace(/\r$/, '');
  const cut = (r) => typeof r.t !== 'string' || r.gone > 0 || (r.t.length > CUT_AT && r.t.endsWith('…'));
  const num = (v) => Number.isInteger(v) && v > 0;
  /* Whether line `line` of `after` is row `r`'s: the same, or for a row that left characters out, its start and as
     long as the row and those together. */
  const same = (line, r) => (r.gone > 0 ? line.startsWith(r.t) && line.length === r.t.length + r.gone : bare(line) === bare(r.t));
  const out = [];
  let n = 1;
  let o = 1;
  const keep = (upTo) => {
    if (upTo > lines.length + 1) return false;
    while (n < upTo) { out.push(lines[n - 1]); n++; o++; }
    return true;
  };
  for (const r of rows) {
    if (r.k === '@' || r.k === '~') continue;
    if (r.k === ' ' || r.k === '+') {
      if (!num(r.n) || r.n < n || !keep(r.n) || n > lines.length || !same(lines[n - 1], r)) return null;
      if (r.k === ' ') {
        if (num(r.o) && r.o !== o) return null;
        out.push(lines[n - 1]);
        o++;
      }
      n++;
    } else if (r.k === '-') {
      if (!num(r.o) || r.o < o || cut(r) || !keep(n + (r.o - o))) return null;
      out.push(crlf && !r.t.endsWith('\r') ? `${r.t}\r` : r.t);
      o++;
    } else return null;
  }
  keep(lines.length + 1);
  if (!out.length) return '';
  if (!ends && crlf) out[out.length - 1] = bare(out[out.length - 1]);
  return out.join('\n') + (ends ? '\n' : '');
}

/* The rows of a change that are on one side of it, `keep` being '-' or '+', what was left out written as an ellipsis. */
const sideOf = (rows, keep) => rows.filter((r) => r.k === ' ' || r.k === keep || r.k === '~' || r.k === '@')
  .map((r) => (r.k === '~' || r.k === '@' ? '…' : String(r.t || ''))).join('\n');

/*
 * A write that left the file as `after`: the whole file before it against `after` where the rows of its change say
 * what it was (beforeWrite()), as Claude Code's panel opens a write that replaced a file; else the changed parts its
 * rows show; else, for a write that made the file or one whose earlier text is not known, nothing against `after`.
 */
function writeSides(change, after) {
  const before = beforeWrite(after, change);
  if (before !== null) return { before, after, whole: true };
  const rows = change && change.kind === 'edit' && Array.isArray(change.rows) ? change.rows : [];
  if (rows.some((r) => r.k === '-')) return { before: sideOf(rows, '-'), after: sideOf(rows, '+'), whole: false };
  return { before: '', after, whole: true };
}

/* The change whose rows say what a write's file was: that of the request that asked for it (view-model.js
   `requestChange`) while the write's row shows the text it writes, else the row's. */
const fileChange = (item) => (item.requestChange && item.change && item.change.kind === 'write' ? item.requestChange : item.change);

/* The text a write's result says it wrote (edit-patch.js `written`), or null. A change rejected in the write's diff is
   not in it, though it is in the call's input. */
function writtenOf(item) {
  const p = item.display && typeof item.display === 'object' ? item.display.patch : null;
  return p && typeof p === 'object' && typeof p.written === 'string' ? p.written : null;
}

/*
 * The diff of a call whose request waits: the request's own `asked` ({ before, after }, the diff the engine gave it,
 * view-model.js rememberDiff), the file as it is against the file with the change made, whole unless it is only the
 * call's own strings, as the engine gives an edit whose whole file it cannot work out (src/engines/claude/
 * edit-preview.js); else the call's own pieces, or what it writes against the file its request's change says it was;
 * else the parts its change rows show.
 */
function waitingSides(item, input, asked) {
  const pieces = input ? piecesOf(input) : [];
  if (asked && typeof asked === 'object' && typeof asked.after === 'string') {
    const before = typeof asked.before === 'string' ? asked.before : '';
    const own = pieces.length === 1 && pieces[0].before === before && pieces[0].after === asked.after;
    return { before, after: asked.after, whole: !own };
  }
  if (pieces.length) return { before: pieces.map((p) => p.before).join(PIECE_GAP), after: pieces.map((p) => p.after).join(PIECE_GAP), whole: false };
  if (input && typeof input.content === 'string' && WRITES.test(String(item.name || ''))) return writeSides(fileChange(item), input.content);
  return rowSides(item);
}

/* The parts the rows of a call's change show, null for a call with none. */
function rowSides(item) {
  const rows = item.change && Array.isArray(item.change.rows) ? item.change.rows : [];
  if (!rows.length || (item.change.kind !== 'edit' && item.change.kind !== 'write')) return null;
  const side = (keep) => rows.filter((r) => r.k === '~' || r.k === ' ' || r.k === keep).map((r) => (r.k === '~' ? '…' : String(r.t || ''))).join('\n');
  return { before: item.change.kind === 'write' ? '' : side('-'), after: side('+'), whole: false };
}

/* `asked`: the diff of the request the call waits on, if it does (waitingSides()). */
function toolDiffSides(item, now, asked = null) {
  if (!item || item.kind !== 'tool') return null;
  /* A call that ended in an error, one you declined or one that failed, left the file as it was: the diff is what it
     asked for, not the file read now. */
  if (item.state === 'error') now = null;
  let input = null;
  try { input = JSON.parse(String(item.input || '')); } catch (_) { input = null; }
  if (input && typeof input !== 'object') input = null;
  if (item.permissionItem) return waitingSides(item, input, asked);
  const written = WRITES.test(String(item.name || '')) ? writtenOf(item) : null;
  if (written !== null) return writeSides(item.change, written);
  if (input) {
    const pieces = piecesOf(input);
    if (pieces.length) {
      const before = typeof now === 'string' ? wholeBefore(now, pieces) : null;
      if (before !== null) return { before, after: now, whole: true };
      return { before: pieces.map((p) => p.before).join(PIECE_GAP), after: pieces.map((p) => p.after).join(PIECE_GAP), whole: false };
    }
    if (typeof input.content === 'string' && WRITES.test(String(item.name || ''))) return writeSides(fileChange(item), input.content);
  }
  /* A write whose input was cut short: what it wrote is the file as it is now, when the rows agree with it. */
  if (WRITES.test(String(item.name || '')) && typeof now === 'string') {
    const before = beforeWrite(now, item.change);
    if (before !== null) return { before, after: now, whole: true };
  }
  return rowSides(item);
}

module.exports = { toolDiffSides };
