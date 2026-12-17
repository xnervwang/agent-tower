// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The foot of a Claude Code or OpenCode page's command menu, as the Claude Code panel's new look ends its own: with
 * nothing typed after the slash, a row under the last section with the version of the agent's program, "v2.1.347", at
 * its right, which can be selected and copied (media/claude-command-sections.css). The panel's old look has Report a
 * problem at the left of that row; its new look, which the page follows, has the version alone. A Codex page's menu
 * has no such row, nor has a menu with words after the slash, nor one whose program has not said its version yet: the
 * host sends the version with the commands (chat-panel.js postCommands, contract.js programVersion).
 *
 *   textOf(version)                               the row's words for `version`: "v" and the version, '' when it is
 *                                                 not one
 *   rowFor({ kind, query, agent, version }, el)   the row to put after the menu's other rows, or null; `el` makes an
 *                                                 element as chat.js el(tag, className, text) does
 *
 * No DOM of its own, so the tests can require it. The pages load it as window.ClaudeVersionRow.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeVersionRow = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const VERSION = /^\d+\.\d+\.\d+[\w.+-]{0,40}$/;

  function textOf(version) {
    const v = String(version == null ? '' : version).trim();
    return VERSION.test(v) ? `v${v}` : '';
  }

  function rowFor({ kind, query, agent, version } = {}, el) {
    if (kind !== 'slash' || agent === 'Codex' || String(query == null ? '' : query) !== '' || typeof el !== 'function') return null;
    const words = textOf(version);
    if (!words) return null;
    const row = el('div', 'menu-version');
    row.append(el('span', 'menu-version-text', words));
    return row;
  }

  return { textOf, rowFor };
}));
