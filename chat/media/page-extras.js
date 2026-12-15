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

  /* The names Codex's page heads a code block with, by the language its fence names, and the other names it takes. */
  const LANG_NAMES = Object.freeze({ arduino: 'Arduino', bash: 'Bash', c: 'C', cpp: 'C++', csharp: 'C#', css: 'CSS', diff: 'Diff', go: 'Go',
    graphql: 'GraphQL', http: 'HTTP', ini: 'INI', java: 'Java', javascript: 'JavaScript', json: 'JSON', kotlin: 'Kotlin', latex: 'LaTeX',
    less: 'Less', lua: 'Lua', makefile: 'Makefile', markdown: 'Markdown', mermaid: 'Mermaid', objectivec: 'Objective-C', perl: 'Perl',
    php: 'PHP', 'php-template': 'PHP template', plaintext: 'Plain text', python: 'Python', 'python-repl': 'Python REPL', r: 'R', ruby: 'Ruby',
    rust: 'Rust', scss: 'SCSS', shell: 'Shell', sql: 'SQL', swift: 'Swift', tsrx: 'TSRX', typescript: 'TypeScript', vbnet: 'Visual Basic .NET',
    wasm: 'WebAssembly', xml: 'XML', yaml: 'YAML' });
  const LANG_ALSO = Object.freeze({ 'c#': 'csharp', 'c++': 'cpp', cs: 'csharp', gql: 'graphql', html: 'xml', js: 'javascript', jsx: 'javascript',
    math: 'latex', md: 'markdown', objc: 'objectivec', patch: 'diff', py: 'python', rb: 'ruby', rs: 'rust', sh: 'bash', tex: 'latex',
    text: 'plaintext', ts: 'typescript', tsx: 'typescript', vb: 'vbnet', yml: 'yaml', zsh: 'bash' });
  /* The names the Claude Code panel's new look heads a code block with, each followed by the other ids a fence may
     give for it. */
  const PANEL_LANGS = new Map(['Bash', 'Batch bat cmd', 'C h', 'C# cs csharp', 'C++ cc cpp hpp', 'Clojure', 'CMake', 'CSS', 'CSV',
    'Dart', 'Diff patch', 'Dockerfile docker', 'Elixir', 'Go golang', 'GraphQL gql', 'Groovy', 'Haskell hs', 'HCL terraform tf', 'HTML', 'HTTP',
    'INI env', 'Java', 'JavaScript cjs js mjs', 'JSON json5 jsonc jsonl', 'JSX', 'Kotlin kt kts', 'LaTeX tex', 'Less', 'Lua', 'Makefile make',
    'Markdown md mdx', 'Mermaid', 'Nginx', 'Objective-C objc', 'OCaml', 'Perl', 'PHP', 'PowerShell ps ps1 pwsh', 'Protobuf proto', 'Python py',
    'R', 'Ruby rb', 'Rust rs', 'Scala', 'SCSS', 'Shell console fish sh shell-session shellscript terminal zsh', 'SQL mysql postgres postgresql',
    'Svelte', 'SVG', 'Swift', 'Text log output plaintext txt', 'TOML', 'TSX', 'TypeScript cts mts ts', 'Vue', 'XML', 'YAML yml', 'Zig']
    .flatMap((e) => { const [name, ...also] = e.split(' '); return [name.toLowerCase(), ...also].map((k) => [k, name]); }));
  /* What heads a code block whose fence names language `id` ('' for none) and that holds `code`. On Codex's page
     (`codex`) that language's name, the id as it is for one it has no name for, and Plain text for none. Elsewhere,
     as the Claude Code panel's new look heads it, the language's name, Code for one it has no name for and Text for
     none; nothing for a block of one line, nor for a Text block whose first line has 14 plain characters or fewer. */
  function codeLangName(id, codex = false, code = '') {
    const raw = String(id || '');
    const key = raw.trim().toLowerCase();
    if (codex) {
      if (!key) return LANG_NAMES.plaintext;
      return LANG_NAMES[LANG_ALSO[key] || key] || raw;
    }
    const text = String(code || '');
    if (!text.trimEnd().includes('\n')) return '';
    const name = PANEL_LANGS.get(key || 'text') || 'Code';
    return name === 'Text' && /^[ -~]{0,14}\r?\n/.test(text) ? '' : name;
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

  return { codeWrapTitle, codeLangName, BRANCH_TITLE, replyForks, takesWords, typedPageCommand, modeTitle };
}));
