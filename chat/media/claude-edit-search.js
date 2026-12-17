// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a click on the file an Edit's row names finds in that file on a Claude Code page, as the Claude Code panel
 * opens it: the call's new text, which the extension then selects and brings to the middle of the editor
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
  /* The text an Edit call `item` on the page of agent `agent` puts in its file, its new_string; '' for any other
     call, for one that puts nothing there, and where the page does not hold its input whole. */
  function searchOf(agent, item) {
    if (agent !== 'Claude Code' || !item || item.kind !== 'tool' || item.name !== 'Edit' || typeof item.input !== 'string') return '';
    let input = null;
    try { input = JSON.parse(item.input); } catch (_) { return ''; }
    return input && typeof input.new_string === 'string' ? input.new_string : '';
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
