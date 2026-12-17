// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words at the right of a Grep's or a Glob's row on a Claude Code page once the call is done, as the Claude Code
 * panel's new look writes them: what the search found, counted by the engine from the whole result
 * (display.search, src/engines/claude/search-count.js), such as "3 lines", "4 files", "12 matches" or
 * "No matches found".
 *
 * Words that open something (`opens`) are a button there, underlined as the row's other words that open a part of the
 * call (chat.css .tool-state[data-opens]): a click on them, Enter or Space opens the call's whole result in an editor
 * tab titled "Grep output" or "Glob output" (chat.js opensPart, the host's openToolPart), and a screen reader is told
 * so (HINT), as the panel's words say it. "No files found" and "No matches found" written alone open nothing.
 *
 * The page writes them in chat.js's fill(); the tests require this file; the page loads it as window.ClaudeSearchCount
 * before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeSearchCount = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SEARCHES = new Set(['Grep', 'Glob']);
  const HINT = 'Press Enter to open the full text in an editor tab';
  /* The longest words the engine writes there ("First 1234567 files"); anything longer is not its. */
  const WORDS_MOST = 40;

  /* { words, opens } at the right of call `item`'s row, or null for none: any other call, one not done, and a result
     the engine gave no count for. */
  function endOf(item) {
    if (!item || item.kind !== 'tool' || !SEARCHES.has(item.name) || item.state !== 'done') return null;
    const s = item.display && typeof item.display === 'object' ? item.display.search : null;
    if (!s || typeof s !== 'object' || typeof s.words !== 'string' || !s.words || s.words.length > WORDS_MOST) return null;
    return { words: s.words, opens: s.opens === true };
  }

  /* Makes the row's words element `node` the words `end` gives (endOf()), a button when they open the result, or takes
     that away again for no end. The words themselves are the caller's to write. */
  function mark(node, end) {
    if (!node) return;
    if (end && end.opens) {
      node.dataset.opens = 'output';
      node.dataset.searchCount = '';
      node.setAttribute('role', 'button');
      node.setAttribute('aria-description', HINT);
      node.tabIndex = 0;
    } else if ('searchCount' in node.dataset) {
      delete node.dataset.opens;
      delete node.dataset.searchCount;
      node.removeAttribute('role');
      node.removeAttribute('aria-description');
      node.removeAttribute('tabindex');
    }
  }

  return { endOf, mark, HINT, WORDS_MOST };
}));
