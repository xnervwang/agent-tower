// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Open in editor on a write's row opens (media/claude-write-open.js), as the Claude Code panel's new look opens a
 * Write's text from its row: { title, text }, titled "Write <file name>", the text being what the call writes:
 *   - the text Claude Code's account of the call says it wrote (`display.patch.written`);
 *   - else the call's input's `content` (`item.input`, the JSON view-model.js keeps);
 *   - else, for an input cut short, the file as it is now (`now`) where the call made it and its lines are the row's;
 *   - else the lines the row's change shows.
 * A Claude Code NotebookEdit's row opens the cell's new source, titled "Notebook cell", as the panel opens it: from the
 * call's input (`new_source`), else from the row's change (view-model.js cellChange).
 * Null for a row that is not a write's, or one with nothing to open.
 */
const path = require('path');

const WRITES = /write|create/i;
const PATH_KEYS = ['filePath', 'file_path', 'filepath', 'path'];
/* How long a row's line is at most before it is cut and ends with an ellipsis (view-model.js DIFF_LINE). */
const CUT_AT = 400;

const inputOf = (item) => {
  try {
    const v = JSON.parse(String(item.input || ''));
    return v && typeof v === 'object' ? v : null;
  } catch (_) { return null; }
};

/* The file's name, from the row's change or the call's input; 'file' where neither gives one. */
function nameOf(item, input) {
  let where = (item.file && item.file.path) || (item.change && item.change.path) || '';
  if (!where && input) where = PATH_KEYS.map((k) => input[k]).find((v) => typeof v === 'string' && v) || '';
  return path.basename(String(where).replace(/\\/g, '/')) || 'file';
}

/* Whether `now`, a file's text, has the lines of the whole file's change `change` and no others. */
function agrees(now, change) {
  const rows = change && Array.isArray(change.rows) ? change.rows : [];
  if (typeof now !== 'string' || !rows.length) return false;
  const lines = now.replace(/\r\n?/g, '\n').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  if (lines.length !== rows.length + (change.more > 0 ? change.more : 0)) return false;
  return rows.every((r, i) => {
    const t = String(r.t || '');
    if (r.gone > 0) return lines[i].length === t.length + r.gone && lines[i].startsWith(t);
    return t.length > CUT_AT && t.endsWith('…') ? lines[i].startsWith(t.slice(0, -1)) : lines[i] === t;
  });
}

/* The new source of NotebookEdit row `item`'s cell, as writeText() opens it; null for a cell the call deletes or
   empties. */
function cellText(item) {
  const input = inputOf(item);
  if (input && input.edit_mode === 'delete') return null;
  const rows = item.change && item.change.kind === 'cell' && Array.isArray(item.change.rows) ? item.change.rows : [];
  const text = input && typeof input.new_source === 'string' ? input.new_source : rows.map((r) => String(r.t || '')).join('\n');
  return text ? { title: 'Notebook cell', text } : null;
}

function writeText(item, now = null) {
  if (item && item.kind === 'tool' && item.name === 'NotebookEdit') return cellText(item);
  if (!item || item.kind !== 'tool' || !WRITES.test(String(item.name || ''))) return null;
  const input = inputOf(item);
  const title = `Write ${nameOf(item, input)}`;
  const p = item.display && typeof item.display === 'object' ? item.display.patch : null;
  if (p && typeof p === 'object' && typeof p.written === 'string') return { title, text: p.written };
  if (input && typeof input.content === 'string') return { title, text: input.content };
  if (item.state === 'done' && agrees(now, item.change)) return { title, text: now };
  const rows = item.change && Array.isArray(item.change.rows) ? item.change.rows : [];
  const text = rows.filter((r) => r && r.k === '+').map((r) => String(r.t || '')).join('\n');
  return text ? { title, text } : null;
}

/* Whether writeText() for `item` would read the file as it is now: a write that ended well whose input was cut short. */
const readsFile = (item) => !!item && item.state === 'done' && WRITES.test(String(item.name || '')) && !inputOf(item);

module.exports = { writeText, readsFile };
