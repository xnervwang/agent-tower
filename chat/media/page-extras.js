// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the chat page decides for a few buttons and commands the Codex page has: a code block's Wrap button and head,
 * Fork from here under a reply, /goal, and the approval policy and sandbox a Codex conversation runs with; and the head
 * of a code block on the other pages, as the Claude Code panel's new look draws it. Logic only, no DOM:
 * the tests require it, and the page loads it as window.ChatExtras before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatExtras = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The title of a code block's Wrap button, which says what a click does; on Codex's page (`codex`) in its words. */
  function codeWrapTitle(on, codex = false) {
    if (codex) return on ? 'Disable word wrap' : 'Enable word wrap';
    return on ? 'Stop wrapping: scroll long lines sideways' : 'Wrap long lines to the width of the panel';
  }

  /* The names the Claude Code panel's new look heads a code block with, each followed by the other ids a fence may
     give for it. */
  const PANEL_LANGS = new Map(['Bash', 'Batch bat cmd', 'C h', 'C# cs csharp', 'C++ cc cpp hpp', 'Clojure', 'CMake', 'CSS', 'CSV',
    'Dart', 'Diff patch', 'Dockerfile docker', 'Elixir', 'Go golang', 'GraphQL gql', 'Groovy', 'Haskell hs', 'HCL terraform tf', 'HTML', 'HTTP',
    'INI env', 'Java', 'JavaScript cjs js mjs', 'JSON json5 jsonc jsonl', 'JSX', 'Kotlin kt kts', 'LaTeX tex', 'Less', 'Lua', 'Makefile make',
    'Markdown md mdx', 'Mermaid', 'Nginx', 'Objective-C objc', 'OCaml', 'Perl', 'PHP', 'PowerShell ps ps1 pwsh', 'Protobuf proto', 'Python py',
    'R', 'Ruby rb', 'Rust rs', 'Scala', 'SCSS', 'Shell console fish sh shell-session shellscript terminal zsh', 'SQL mysql postgres postgresql',
    'Svelte', 'SVG', 'Swift', 'Text log output plaintext txt', 'TOML', 'TSX', 'TypeScript cts mts ts', 'Vue', 'XML', 'YAML yml', 'Zig']
    .flatMap((e) => { const [name, ...also] = e.split(' '); return [name.toLowerCase(), ...also].map((k) => [k, name]); }));
  /* What heads a code block whose fence names language `id` ('' for none) and that holds `code`, as the Claude Code
     panel's new look heads it: the language's name, Code for one it has no name for and Text for none; nothing for a
     block of one line, nor for a Text block whose first line has 14 plain characters or fewer. */
  function codeLangName(id, code = '') {
    const key = String(id || '').trim().toLowerCase();
    const text = String(code || '');
    if (!text.trimEnd().includes('\n')) return '';
    const name = PANEL_LANGS.get(key || 'text') || 'Code';
    return name === 'Text' && /^[ -~]{0,14}\r?\n/.test(text) ? '' : name;
  }
  /* Whether `id`, as a fence gives it, is a language the panel has a name for (PANEL_LANGS), in any case. */
  const panelKnows = (id) => PANEL_LANGS.has(String(id || '').toLowerCase());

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
   * slash, the name of one of the host's commands in `page` that takes words, or one of its other names (`aliases`, as
   * /plugins for /plugin), and nothing or the words after a space; null for anything else, and for a name the agent has
   * a command of its own for (`agent`), as the slash menu then lists the agent's. `name` is the name typed.
   */
  function typedPageCommand(text, page, agent) {
    const m = /^\/([A-Za-z][\w-]*)(?:\s+([\s\S]*))?$/.exec(String(text == null ? '' : text).trim());
    const aliasOf = (n) => (Array.isArray(page) ? page : []).some((c) => c && c.args === true && Array.isArray(c.aliases) && c.aliases.includes(n));
    if (!m || !(takesWords(m[1], page) || aliasOf(m[1]))) return null;
    const over = (Array.isArray(page) ? page : []).some((c) => c && (c.name === m[1] || (c.args === true && Array.isArray(c.aliases) && c.aliases.includes(m[1]))) && c.over === true);
    const own = !over && (Array.isArray(agent) ? agent : []).some((c) => c && typeof c.name === 'string' && c.name.toLowerCase() === m[1].toLowerCase());
    return own ? null : { name: m[1], text: (m[2] || '').trim() };
  }

  /* The host's Goal row of `page` (the 'commands' message's list) while it stands for Persistent mode, as Codex's
     composer has its Goal command take Persistent mode's action (src/host/codex-composer.js goalCommand), else null. */
  const persistentGoalRow = (page) => (Array.isArray(page) ? page : []).find((c) => c && c.name === 'goal' && c.persistent === true) || null;
  /* What /goal with no words does on a Codex page, picked from the menu or typed in full: 'persistent' while the Goal
     row stands for Persistent mode, which it then turns on as /persistent does, the message sent next going as it is;
     else 'goal', goal mode, where the conversation takes goals (`goals`), the message sent next being the goal; else ''. */
  function bareGoal(page, goals) {
    if (persistentGoalRow(page)) return 'persistent';
    return goals === true ? 'goal' : '';
  }
  /* The words of the "+" menu's Goal while the Goal row stands for Persistent mode, which are that row's; '' otherwise. */
  function goalWords(page) {
    const row = persistentGoalRow(page);
    return row ? String(row.description || '') : '';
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

  /* Whether the slash menu's row `it`, picked with Enter or a click on the page of agent `agent`, runs at once though
     its command takes words: the page's /fork, which Claude Code's panel registers as an action that forks the whole
     session when picked, its optional prompt typed after the command instead, /copy, which copies the last response
     when picked, its N (2 for the response before) typed after it instead, Report a problem (the page's /feedback as
     the panel's action), which opens the feedback box or says reports are off, and Sandbox, which opens the Sandbox
     dialog as the panel's action does, /sandbox exclude <pattern> typed in full instead. On a Claude Code page
     /feedback and /bug too, which open that box as the panel's rows of those names do, the report typed after the
     command instead, and /plugin, which opens the Plugins dialog as the panel's row does, /plugin install <plugin>
     typed in full instead. Codex's page has a fork menu of its own. */
  const PICKED_RUNS = Object.freeze(['fork', 'copy']);
  const PICKED_ACTIONS = Object.freeze(['report-problem', 'sandbox']);
  const CLAUDE_PICKED_RUNS = Object.freeze(['feedback', 'bug', 'plugin']);
  function runsWhenPicked(it, agent) {
    return !!it && it.page === true && typeof it.run === 'function' && agent !== 'Codex'
      && (PICKED_RUNS.includes(it.name) || PICKED_ACTIONS.includes(it.action) || (agent === 'Claude Code' && CLAUDE_PICKED_RUNS.includes(it.name)));
  }

  /* The "/name" a message of yours starts with when `name` is one of the commands in `lists` (the agent's and the
     page's, each [{ name }]) and a space or the end follows it, as Claude Code's panel draws that name of a sent slash
     command in its command font; '' for any other message. With `recorded` true (a message the program recorded as a
     command it ran) it gives the name even when the lists do not have it yet, as the panel trusts the record first. */
  function sentCommandName(text, lists, recorded = false) {
    const m = /^\/([A-Za-z][\w:.-]*)(?=\s|$)/.exec(String(text == null ? '' : text));
    if (!m) return '';
    if (recorded === true) return m[0];
    const name = m[1].toLowerCase();
    const known = (Array.isArray(lists) ? lists : []).some((list) => (Array.isArray(list) ? list : [])
      .some((c) => c && typeof c.name === 'string' && c.name.toLowerCase() === name));
    return known ? m[0] : '';
  }

  /* The time stamp at `ms` of a note in the conversation, such as a command's answer, as the Claude Code panel's new
     look stamps a reply ("10:33 AM"); '' for none. */
  function noteTime(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '';
    return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' });
  }

  /* Splits a note the program gives in the form note_and_more as the panel does, which draws the parts apart: the
     first paragraph (up to the first blank line) is cut at its first " · " into `head` and `more`, and `rest` is the
     rest of the note. `head` ends in a no-break space and "· " in place of the separator. null when the first
     paragraph has no separator. */
  const NOTE_MORE = ' \u00b7 ';
  function noteMoreParts(text) {
    const s = String(text == null ? '' : text);
    const blank = /\n[ \t]*\n/.exec(s);
    const end = blank ? blank.index : s.length;
    const at = s.indexOf(NOTE_MORE);
    if (at < 0 || at >= end) return null;
    return { head: `${s.slice(0, at)}\u00a0\u00b7 `, more: s.slice(at + NOTE_MORE.length, end), rest: s.slice(end) };
  }

  return { codeWrapTitle, codeLangName, panelKnows, BRANCH_TITLE, replyForks, takesWords, typedPageCommand, bareGoal, goalWords, modeTitle, runsWhenPicked, sentCommandName,
    noteTime, noteMoreParts };
}));
