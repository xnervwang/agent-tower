// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page's model and mode buttons say before the conversation's program has said what it runs, as
 * while the folder's trust is asked and no program has started, so that neither names a value the conversation may not
 * run with.
 *
 *   unsetName(list, selection, names)
 *                     the model button's name while the conversation runs no model yet: the row of `list` (the page's
 *                     model list) that `selection` (the conversation's pick, 'claude/default' while none) names, named
 *                     as the button names it once it runs (`names`: { pill(row), listed(row), unlisted(id) }, chat.js's
 *                     pillName, listedName and modelLabel), a model the list has no row of, as one the settings name,
 *                     by its id. A Default the list cannot resolve to a model (a list the program has not given yet) is
 *                     not named: { name: 'Model', unknown: true }, as Claude Code's panel's button reads before it
 *                     knows a model. null without a selection.
 *   PENDING_MODE      the word the mode button shows while the mode is pending (the engine's `pending` mode option)
 *   PENDING_TIP       its tooltip then
 *   placeholder(sel, doc)
 *                     puts at the head of select `sel` an option that holds the button's word while the mode is pending,
 *                     disabled, so that neither the mode menu nor Shift+Tab offers it, and selects it
 *   WORDS_KEY         the key in the page's storage (localStorage) of the model button's words as it last showed them
 *                     once a program had said its effort, as Claude Code's panel keeps its pill's words
 *                     (claude-vscode-last-model-words in its webview, 2.1.358)
 *   keptWords(name, effort)
 *                     what goes under WORDS_KEY for the button naming model `name` with effort word `effort` ('' for
 *                     none), as a string
 *   heldEffort(kept, name)
 *                     while no program has said the effort (the engine's effort option is `pending`), the effort word the
 *                     button showed last when it named `name`, '' for none, from `kept` (what WORDS_KEY holds); null when
 *                     nothing usable is kept or the button last named another model, which leaves the button's effort as
 *                     the option gives it. The panel's pill keeps its words in the same way until its program has said.
 *
 * No DOM of its own, so the tests can require it. The pages load it as window.ClaudeStartPills.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeStartPills = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const UNKNOWN = 'Model';
  const PENDING_MODE = 'Mode';
  const PENDING_TIP = 'The mode shows when Claude Code is ready';
  const PLACEHOLDER = 'mode-pending';

  function unsetName(list, selection, names = {}) {
    const id = String(selection || '');
    if (!id) return null;
    const rows = Array.isArray(list) ? list.filter((m) => m && typeof m.id === 'string') : [];
    const bare = id.replace(/\[1m\]$/i, '');
    const row = rows.find((m) => m.id === id) || rows.find((m) => m.id === bare);
    const value = id.replace(/^claude\//, '');
    if (!row) {
      if (value === 'default') return { name: UNKNOWN, unknown: true };
      const unlisted = typeof names.unlisted === 'function' ? String(names.unlisted(id) || '') : '';
      return unlisted ? { name: unlisted, unknown: false } : null;
    }
    const pill = typeof names.pill === 'function' ? String(names.pill(row) || '') : '';
    if (pill) return { name: pill, unknown: false };
    /* The Default names no model until a program has resolved it; one it resolved to a model of no known family keeps
       its row's name, as the button names it once it runs. */
    if (row.id === 'claude/default' && !row.resolvedModel) return { name: UNKNOWN, unknown: true };
    const listed = typeof names.listed === 'function' ? String(names.listed(row) || '') : '';
    return { name: listed || String(row.name || value), unknown: false };
  }

  function placeholder(sel, doc) {
    if (!sel || !doc) return null;
    const o = doc.createElement('option');
    o.value = '';
    o.textContent = PENDING_MODE;
    o.disabled = true;
    o.hidden = true;
    o.className = PLACEHOLDER;
    sel.insertBefore(o, sel.firstChild);
    sel.value = '';
    return o;
  }

  const WORDS_KEY = 'agentTower.claude.modelWords';
  function keptWords(name, effort) {
    return JSON.stringify([String(name || ''), String(effort || '')]);
  }
  function heldEffort(kept, name) {
    let words = null;
    try { words = JSON.parse(String(kept || 'null')); } catch (_) { words = null; }
    if (!Array.isArray(words) || typeof words[0] !== 'string' || !words[0] || typeof words[1] !== 'string') return null;
    return words[0] === String(name || '') ? words[1] : null;
  }

  return { unsetName, placeholder, keptWords, heldEffort, UNKNOWN, PENDING_MODE, PENDING_TIP, PLACEHOLDER, WORDS_KEY };
}));
