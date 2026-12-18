// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which call rows name their file as a link on a Claude Code or OpenCode page before the extension has said the file
 * is there, as the Claude Code panel's new look draws a Read's, an Edit's, a Write's and a NotebookEdit's file: a link
 * from the moment the row is drawn, so also the file of a Write still waiting for its answer, or one declined, which is
 * not there yet.
 * A click on such a link while its file is not there says so (src/host/claude-missing-file.js). The file of any other
 * call, and every file on Codex's page, is linked only once the extension says it exists (media/chat.js
 * paintToolFile). The tests require this file; the page loads it as window.ClaudeFileNameLink before chat.js.
 *
 * The hover of such a link is the panel's too (tipOf): none, the folder after the name giving the rest of the path,
 * except on the row of an Edit or a Write of Claude's plan file, named "plan", whose hover is the plan file's path.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeFileNameLink = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The calls whose row the panel heads with its file's name as a link: Claude Code names them so, OpenCode in lower
     case. Claude Code's NotebookEdit, headed with its notebook's name, is matched separately in linksAlways. */
  const NAMED = new Set(['read', 'edit', 'write']);

  /* Whether a row of call `name` on the page of agent `agent` links its file whether or not the file is there. */
  function linksAlways(agent, name) {
    return agent !== 'Codex' && typeof name === 'string' && (NAMED.has(name.toLowerCase()) || (agent === 'Claude Code' && name === 'NotebookEdit'));
  }

  /* The calls of a Claude Code page whose row the panel draws without a hover on its file either: a NotebookEdit's,
     whose file's name is a link without one, a Grep's and a Glob's, whose path is words and no link, a Monitor's,
     whose words are its description, and a SendUserFile's, whose files' names are links without one. */
  const TIPLESS = new Set(['NotebookEdit', 'Grep', 'Glob', 'Monitor', 'SendUserFile']);

  /* The hover of the linked file `file` ({ path, line? }) on a row of call `name` on agent `agent`'s page, `planFile`
     when the row is an Edit's or a Write's of Claude's plan file: the plan file's whole path there; '' on any other row
     that linksAlways, and on a Claude Code page's TIPLESS rows, for no hover, which also keeps the hover of the row the
     name is in off it; elsewhere what a click does, "Open <path>", with the line it opens at. */
  function tipOf(agent, name, file, planFile) {
    const path = file && typeof file.path === 'string' ? file.path : '';
    if (!path) return '';
    if (agent !== 'Codex' && planFile === true) return path;
    if (linksAlways(agent, name) || (agent === 'Claude Code' && TIPLESS.has(name))) return '';
    return `Open ${path}${file.line ? ` at line ${file.line}` : ''}`;
  }

  return { linksAlways, tipOf, TIPLESS };
}));
