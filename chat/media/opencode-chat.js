// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the chat page (media/chat.js) does on an OpenCode page that no other page does, its page part. create(S) is
 * for the page: chat.js calls it once on an OpenCode page with the names of its own that S gives, and it gives back
 * `names`, the modules chat.js reads by those names (null where the page has none), and the hooks chat.js asks for with
 * hook(name) where it would otherwise branch on the page. chat.js asks this part before the panel look's
 * (claude-chat.js), so where both have a hook an OpenCode page takes its own. Any other page makes none of it, so
 * hook() gives that page's own hooks there, or null, and chat.js keeps its shared way.
 *
 * create's body keeps the indent of the top of chat.js's page closure, so the lines moved here from there read as they
 * did there.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpenCodeChat = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The part of chat.js an OpenCode page makes: `S` holds the names of chat.js's its modules and hooks use. */
  function create(S) {
  const { AGENT, window, P } = S;
  /* An OpenCode page's Implement this plan?, about a turn run in plan mode (opencode-plan.js). */
  const OP = AGENT === 'OpenCode' && window.OpenCodePlan ? window.OpenCodePlan : null;
  /* An OpenCode page's Recent models over the list of models in its model menu (media/recent-models.js), which chat.js
     draws there. */
  const RM = AGENT === 'OpenCode' && window.RecentModels ? window.RecentModels : null;
  /* The question of an open request's card in the words of the Claude Code panel's new look, set in `lines`: for a
     file's write or edit "Allow write to <file>?" or "Make this edit to <file>?", its file named once, and about a
     command "Allow this bash command?" for its bash tool, "Allow this shell command?" for its other shell tool. It
     gives { searchAsk, mcpAsk } as the panel look's does, both null: an OpenCode page has neither (fill). */
  function askLines(lines, req) {
    if (/^(write|edit)$/.test(String(req.kind || '')) && req.path) {
      Object.assign(lines, { label: req.kind === 'write' ? 'Allow write to' : 'Make this edit to', tool: `${P.pathParts(req.path).name}?`, file: P.pathParts(req.path).name });
    }
    if (req.command && P.isShell(req.tool)) {
      Object.assign(lines, { label: `Allow this ${/^bash$/i.test(String(req.tool)) ? 'bash' : 'shell'} command?`, tool: '' });
    }
    return { searchAsk: null, mcpAsk: null };
  }
  /* The Copy button's words under a reply, its hover and its name for a screen reader alike: Copy the reply. */
  function replyCopy() {
    return 'Copy the reply';
  }
  return {
    names: {
      OP,
      RM,
    },
    askLines,
    replyCopy,
  };
  }

  return { create };
}));
