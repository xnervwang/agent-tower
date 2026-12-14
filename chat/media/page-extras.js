// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the chat page decides for a few buttons and commands the Codex page has: a code block's Wrap button, Fork from
 * here under a reply, /goal, and the approval policy and sandbox a Codex conversation runs with. Logic only, no DOM:
 * the tests require it, and the page loads it as window.ChatExtras before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatExtras = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The title of a code block's Wrap button, which says what a click does. */
  function codeWrapTitle(on) {
    return on ? 'Stop wrapping: scroll long lines sideways' : 'Wrap long lines to the width of the panel';
  }

  /* The title of Fork from here under a reply. */
  const BRANCH_TITLE = 'Fork from here: a new conversation with everything up to this reply, in a new tab';

  /*
   * Where Fork from here under each reply forks: `rows` are the log's rows in order ({ id, kind, reply }, `reply` for
   * a turn's reply that has the button). Returns a Map from such a reply's id to { whole: true } when no message of
   * yours follows it, so the copy of the whole conversation is the conversation up to it; or { before: <id> } naming
   * the first message of yours after it, before which the conversation is copied. A reply gets none while the
   * conversation is not idle (`idle`), or when its agent cannot make that copy: `whole` for the whole conversation,
   * `before` for a copy before a message.
   */
  function replyForks(rows, { idle, before, whole } = {}) {
    const out = new Map();
    if (!idle) return out;
    let next = '';
    const list = Array.isArray(rows) ? rows : [];
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (!r || !r.id) continue;
      if (r.kind === 'user') { next = r.id; continue; }
      if (!r.reply) continue;
      if (next && before) out.set(r.id, { before: next });
      else if (!next && whole) out.set(r.id, { whole: true });
    }
    return out;
  }

  /* Whether the host's page command `name` (of `page`, the 'commands' message's list) takes the words typed after it. */
  function takesWords(name, page) {
    return (Array.isArray(page) ? page : []).some((c) => c && c.name === name && c.args === true);
  }

  /*
   * A page command typed with its words, as /goal <objective>: { name, text } when `text` (the whole message box) is a
   * slash, the name of one of the host's commands in `page` that takes words, and nothing or the words after a space;
   * null for anything else, and for a name the agent has a command of its own for (`agent`), as the slash menu then
   * lists the agent's.
   */
  function typedPageCommand(text, page, agent) {
    const m = /^\/([A-Za-z][\w-]*)(?:\s+([\s\S]*))?$/.exec(String(text == null ? '' : text).trim());
    if (!m || !takesWords(m[1], page)) return null;
    const over = (Array.isArray(page) ? page : []).some((c) => c && c.name === m[1] && c.over === true);
    const own = !over && (Array.isArray(agent) ? agent : []).some((c) => c && typeof c.name === 'string' && c.name.toLowerCase() === m[1].toLowerCase());
    return own ? null : { name: m[1], text: (m[2] || '').trim() };
  }

  /* The mode's tooltip `base` with the approval policy and sandbox the next turn runs with ({ approval, sandbox } from
     the 'options' message). */
  function modeTitle(base, policy) {
    const p = policy && typeof policy === 'object' ? policy : null;
    if (!p || !p.approval) return String(base || '');
    const parts = [`approval ${p.approval}`];
    if (p.sandbox) parts.push(`sandbox ${p.sandbox}`);
    return `${base}. The next turn runs with ${parts.join(', ')}`;
  }

  return { codeWrapTitle, BRANCH_TITLE, replyForks, takesWords, typedPageCommand, modeTitle };
}));
