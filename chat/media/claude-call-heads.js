// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of a call's row on a Claude Code or OpenCode page as one run of text, as the Claude Code panel's new look
 * writes the row of a failed command and of an MCP call, for the chat page (media/chat.js; claude-call-heads.css lays
 * the run out):
 *
 * - about()    what an MCP call works on, the file the editor's problems are asked for among them, in a part of its
 *              own after the tool's words, a space before it, in the small size and the quiet ink: "Rates MCP · lookup
 *              rate  groceries".
 * - together() whether the tool's words keep together, moving whole to the next line when they do not fit after the
 *              dot: up to TOGETHER characters, as the panel keeps them.
 * - beside()   the words the row shows at the right of its first line ("Exit code 1"), which the run keeps room for
 *              on that line only, so that the lines after it start under the tool's name.
 * - fields()   an MCP call's input under its Request, when every field of it is one line of plain words, as the panel
 *              lists it: a line for each field, its name in a column of the names, then its value, no colon between.
 *
 * The functions take the row's parts and no state of their own, so the tests can require this file; the page loads it
 * as window.ClaudeCallHeads before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCallHeads = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* How many characters an MCP tool's words are at most to keep together. */
  const TOGETHER = 24;

  /* Writes `text`, what the call works on, in the span.tool-about after `summary`, the tool's words: made with a space
     before it the first time there is something to write, hidden while there is nothing. Gives back the span, or null
     for a row that never had one. */
  function about(summary, text, doc) {
    const words = typeof text === 'string' ? text : '';
    const lead = summary && summary.parentElement;
    let box = lead ? lead.querySelector(':scope > .tool-about') : null;
    if (!box && !words) return null;
    if (!box) {
      box = doc.createElement('span');
      box.className = 'tool-about';
      summary.after(doc.createTextNode(' '), box);
    }
    if (box.textContent !== words) box.textContent = words;
    box.hidden = !words;
    return box;
  }

  /* Marks `summary` data-together while its words, `words`, keep together (TOGETHER). */
  function together(summary, words) {
    const n = typeof words === 'string' ? [...words].length : 0;
    summary.toggleAttribute('data-together', n > 0 && n <= TOGETHER);
  }

  /* Gives `lead`, the run of the row's words, the words at the right of its first line, `text`, as data-beside; none
     while there are none. */
  function beside(lead, text) {
    if (!lead) return;
    const words = typeof text === 'string' ? text : '';
    if (words) { if (lead.dataset.beside !== words) lead.dataset.beside = words; } else if ('beside' in lead.dataset) delete lead.dataset.beside;
  }

  /* The fields of `raw`, a call's input as JSON, when it is an object of fields that are all one line of plain words
     (text without a line break, a number, true, false or null): [[name, value]], each value as it reads; else null. */
  function plainFields(raw) {
    let v;
    try { v = JSON.parse(String(raw || '')); } catch (_) { return null; }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const entries = Object.entries(v);
    const plain = (x) => x === null || typeof x === 'number' || typeof x === 'boolean' || (typeof x === 'string' && !x.includes('\n'));
    return entries.length && entries.every(([, x]) => plain(x)) ? entries.map(([k, x]) => [k, String(x)]) : null;
  }

  /* Writes `raw`'s fields (plainFields) in `pre` as a field each, span.field with the name in span.field-name and the
     value in span.field-value; marks `pre` data-fields. Leaves `pre` as it is, unmarked, for an input that is not all
     plain fields, and as it is when it holds these fields already. Gives back whether it holds fields. */
  function fields(pre, raw, doc) {
    const list = plainFields(raw);
    const key = list ? JSON.stringify(list) : '';
    if (!list) { delete pre.dataset.fields; return false; }
    if (pre.dataset.fields === key && pre.firstChild === pre.fieldsFirst) return true;
    pre.dataset.fields = key;
    pre.replaceChildren(...list.map(([k, x]) => {
      const row = doc.createElement('span');
      row.className = 'field';
      const name = doc.createElement('span');
      name.className = 'field-name';
      name.textContent = k;
      const value = doc.createElement('span');
      value.className = 'field-value';
      value.textContent = x;
      row.append(name, value);
      return row;
    }));
    pre.fieldsFirst = pre.firstChild;
    return true;
  }

  return { about, together, beside, plainFields, fields, TOGETHER };
}));
