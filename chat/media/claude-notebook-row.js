// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A NotebookEdit's row on a Claude Code page, as the Claude Code panel's new look heads it:
 *
 *   its name   "Edit notebook cell", or "Insert notebook cell" and "Delete notebook cell" for those edit modes
 *   its link   the notebook's name, then a colon and the cell's id but where the call inserts a cell ("calc.ipynb:c1"):
 *              the row's words, which chat.js makes a link to the notebook once the extension says it is there
 *              (paintToolFile, the call's file from its notebook_path), so a click opens the notebook in the editor;
 *              a screen reader names the link by those words. The colon and the id are in the quiet ink
 *              (claude-notebook-row.css). The folder the notebook is in follows the link, as on any file's row: the
 *              row's words are the notebook's path and the id (`words`), which chat.js splits as it splits a file's.
 *   after it   for an insert, " after " and the id of the cell the new one goes after (chat.js puts it after the link).
 *   its end    at the row's right after the call succeeded, for a cell with no lines to show: "Deleted" for a delete,
 *              "Empty cell" for a cell given an empty source. Any other cell shows its lines under the row, with their
 *              count at the row's right (src/ui/view-model.js cellChange).
 *
 * A call whose input names no notebook has the name alone. It has no DOM but for cellPart(), so the tests can require
 * it; the page loads it as window.ClaudeNotebookRow before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeNotebookRow = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const MODES = Object.freeze({ insert: 'Insert', delete: 'Delete' });

  /* The call's input, an object, from the JSON its row keeps; null for any other. */
  function inputOf(raw) {
    let v = raw;
    if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch (_) { return null; } }
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  }

  /* The last part of path `p`, after its last slash or backslash. */
  const baseName = (p) => String(p).split(/[\\/]/).pop();

  /* { name, words, link, cell, after, end } for the row of NotebookEdit call input `raw`: `words` the row's words, the
     notebook's path and the id; `link` the words linked once they are split from the folder ('' for none), `cell` the
     colon and the cell's id at the end of them ('' for none), `after` the words after the link, `end` the words at the
     row's right after the call succeeded ('' where the row shows its count of lines instead). */
  function head(raw) {
    const input = inputOf(raw) || {};
    const mode = typeof input.edit_mode === 'string' ? input.edit_mode : 'replace';
    const name = `${MODES[mode] || 'Edit'} notebook cell`;
    const end = mode === 'delete' ? 'Deleted' : typeof input.new_source !== 'string' || input.new_source ? '' : 'Empty cell';
    const file = typeof input.notebook_path === 'string' ? baseName(input.notebook_path) : '';
    if (!file) return { name, words: '', link: '', cell: '', after: '', end };
    const id = typeof input.cell_id === 'string' && input.cell_id ? input.cell_id : '';
    const cell = id && mode !== 'insert' ? `:${id}` : '';
    return { name, words: input.notebook_path + cell, link: file + cell, cell, after: id && mode === 'insert' ? ` after ${id}` : '', end };
  }

  /* Puts the colon and the cell's id at the end of the row's words `node` in a span.tool-cell of their own, the words
     otherwise as they are; leaves `node` alone when its words do not end so, or are not one run of text. */
  function cellPart(node, cell, doc) {
    if (!node || !cell) return;
    const last = node.lastChild;
    if (last && last.nodeType === 1 && last.classList.contains('tool-cell') && last.textContent === cell) return;
    if (node.childNodes.length !== 1 || !last || last.nodeType !== 3 || !last.data.endsWith(cell) || last.data === cell) return;
    const span = doc.createElement('span');
    span.className = 'tool-cell';
    span.textContent = cell;
    node.replaceChildren(doc.createTextNode(last.data.slice(0, -cell.length)), span);
  }

  return { head, cellPart, baseName };
}));
