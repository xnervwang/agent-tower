// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which call rows name their file as a link on a Claude Code or OpenCode page before the extension has said the file
 * is there, as the Claude Code panel's new look draws a Read's, an Edit's and a Write's file: a link from the moment
 * the row is drawn, so also the file of a Write still waiting for its answer, or one declined, which is not there yet.
 * A click on such a link while its file is not there says so (src/host/claude-missing-file.js). The file of any other
 * call, and every file on Codex's page, is linked only once the extension says it exists (media/chat.js
 * paintToolFile). The tests require this file; the page loads it as window.ClaudeFileNameLink before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeFileNameLink = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The calls whose row the panel heads with its file's name as a link: Claude Code names them so, OpenCode in lower
     case. */
  const NAMED = new Set(['read', 'edit', 'write']);

  /* Whether a row of call `name` on the page of agent `agent` links its file whether or not the file is there. */
  function linksAlways(agent, name) {
    return agent !== 'Codex' && typeof name === 'string' && NAMED.has(name.toLowerCase());
  }

  return { linksAlways };
}));
