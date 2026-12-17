// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a click on the file an Edit's row names finds in that file on a Claude Code or OpenCode page, as the Claude
 * Code panel opens it: the call's new text, which the extension then selects and brings to the middle of the editor
 * (src/host/claude-edit-search.js). The page reads the text from the call's input as it keeps it, so an Edit whose
 * input was cut for being too long, and every other row, opens its file as before. Other pages do not send it. The
 * tests require this file; the page loads it as window.ClaudeEditSearch before chat.js, which adds what searchFor gives
 * to the openFile message of a click on a row's file (media/chat.js).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeEditSearch = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The edit call of each page that looks for its text, and the key of its input that holds that text: Claude Code's
     Edit and its new_string, OpenCode's edit and its newString. */
  const EDITS = { 'Claude Code': ['Edit', 'new_string'], OpenCode: ['edit', 'newString'] };

  /* The text an edit call `item` on the page of agent `agent` puts in its file; '' for any other call, for one that
     puts nothing there, and where the page does not hold its input whole. */
  function searchOf(agent, item) {
    const edit = Object.prototype.hasOwnProperty.call(EDITS, agent) ? EDITS[agent] : null;
    if (!edit || !item || item.kind !== 'tool' || item.name !== edit[0] || typeof item.input !== 'string') return '';
    let input = null;
    try { input = JSON.parse(item.input); } catch (_) { return ''; }
    return input && typeof input[edit[1]] === 'string' ? input[edit[1]] : '';
  }

  /* What the openFile message of a click on link `link` adds: { searchText } where the link is the file an Edit's row
     names, otherwise nothing. `entryOf(id)` gives the page's entry of the row with that data-id. */
  function searchFor(agent, link, entryOf) {
    const holder = link && link.classList && link.classList.contains('tool-summary') && typeof link.closest === 'function' ? link.closest('[data-id]') : null;
    const entry = holder ? entryOf(holder.dataset.id) : null;
    const searchText = entry && entry.summary === link ? searchOf(agent, entry.item) : '';
    return searchText ? { searchText } : {};
  }

  return { searchOf, searchFor };
}));
