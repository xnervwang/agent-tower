// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a shell call's command takes one row of its box on a Claude Code or OpenCode page, as the Claude Code panel's
 * new look judges it: the command is one line, blank space at its end aside, and ONE_ROW characters at most, the whole
 * command counted. Outside a high contrast theme the output of such a command follows it with no line between them
 * (claude-row-look.css, the input row's `one-row`); a longer command, or one of several lines, keeps the line.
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

  return { oneRow, ONE_ROW };
}));
