// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a shell call's command takes one row of its box on a Claude Code or OpenCode page, as the Claude Code panel's
 * new look judges it: the command is one line, blank space at its end aside, and ONE_ROW characters at most, the whole
 * command counted. Outside a high contrast theme the output of such a command follows it with no line between them
 * (claude-row-look.css, the input row's `one-row`); a longer command, or one of several lines, keeps the line, and so
 * does a call a hook, a rule of the settings or Don't ask mode refused (refused()), whose row says why, as the panel
 * keeps the line over the row of a refusal's reason.
 *
 * It has no DOM, so the tests can require it. The pages load it as window.ClaudeShellBox.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeShellBox = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const ONE_ROW = 40;

  /* Whether `command` (the text the row shows) takes one row; false for none. */
  function oneRow(command) {
    const text = typeof command === 'string' ? command : '';
    return text.length > 0 && text.length <= ONE_ROW && !text.trimEnd().includes('\n');
  }

  /* What can refuse a call without asking the user and have its row say why, as the engine names it (`refusedBy`); auto
     mode's refusal has a row of its own (claude-extras.js blockOf). */
  const REFUSED_BY = new Set(['rule', 'hook', 'dont_ask', 'auto_mode']);

  /* Whether tool row `item` is a call refused so, and not one the user declined or stopped (`outcome`). */
  function refused(item) {
    return !!item && typeof item === 'object' && REFUSED_BY.has(item.refusedBy) && !item.outcome;
  }

  return { oneRow, refused, ONE_ROW };
}));
