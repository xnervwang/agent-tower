// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page's logic that needs no DOM, so the tests can require it. The page loads it as window.ChatComposer.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => require('./slash-match.js') : () => root.SlashMatch, node ? () => require('./edit-keys.js') : () => root.EditKeys);
  if (node) module.exports = api;
  else root.ChatComposer = api;
}(typeof self !== 'undefined' ? self : this, (matchOf, editKeysOf) => {
  /* The most commands the slash menu lists for one query. */
  const COMMANDS_SHOWN = 300;

  /*
   * The command being typed at the caret, as the menu of the agent named `agentName` takes one: { start, end, query },
   * `start` the slash's place. A "/" counts at the start of the box or after a space, anywhere in it.
   *   Codex          as Codex's composer: the slash and then letters, digits, marks or ".:_/\-" up to the caret, which
   *                  are the query; `end` is the caret
   *   any other      as Claude Code's panel: the slash and then no space or slash, with the caret anywhere from the
   *                  slash to the end of that word, which is the query; `end` is the word's end
   */
  const CODEX_SLASH = /(?:^|\s)\/([\p{L}\p{N}\p{M}.:_/\\-]*)$/u;
  function slashToken(text, caret, { agentName } = {}) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    if (agentName === CODEX) {
      const m = CODEX_SLASH.exec(t.slice(0, at));
      return m ? { start: at - m[1].length - 1, end: at, query: m[1] } : null;
    }
    for (const m of t.matchAll(/(?:^|\s)\/[^\s/]*/g)) {
      const start = m.index + m[0].indexOf('/');
      const end = m.index + m[0].length;
      if (at >= start && at <= end) return { start, end, query: t.slice(start + 1, end) };
    }
    return null;
  }

  /* Whether the box holds words besides the command being typed (`token`, as slashToken gives it), which Claude Code's
     panel asks before it lights a row of its menu. */
  function slashAround(text, token) {
    const t = String(text || '');
    return !!token && (t.slice(0, token.start) + t.slice(token.end)).trim() !== '';
  }

  /* Codex's commands that its composer lists only while the box holds nothing but a command (its requiresEmptyComposer
     ones), by the names the pages give them. */
  const CODEX_EMPTY_ONLY = Object.freeze(['compact', 'fork', 'init', 'new', 'review']);
  /* Whether a Codex conversation's box holds words of a message, as Codex's composer asks before it lists those: any
     words but a "/" word alone on its line. */
  function codexDraft(text) {
    const t = String(text || '');
    return t.trim() !== '' && !/^\s*\/[^/\r\n]*\s*$/.test(t);
  }

  /* The agent whose menus match as Codex's does; every other agent's match as Claude Code's panel does. */
  const CODEX = 'Codex';
  const named = (list) => (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === 'string' && c.name);

  /* A command as Claude Code's panel holds one in its menu (slash-match.js claudeMenu): a switch by its label, any
     other as a slash command, "/<name>" with the id "slash-command-<name>". */
  /* `menuId`: the id the panel registers a row of its own by (/help's), which the search reads in place of the slash
     command's. */
  function asClaude(c) {
    const toggle = typeof c.toggle === 'boolean';
    return { label: toggle ? String(c.label || c.name) : `/${c.name}`, id: toggle ? c.name : (typeof c.menuId === 'string' && c.menuId) || `slash-command-${c.name}`,
      description: String(c.description || ''), ...(typeof c.menuDescription === 'string' && c.menuDescription ? { menuDescription: c.menuDescription } : {}),
      ...(typeof c.sortPriority === 'number' ? { sortPriority: c.sortPriority } : {}), ...(Array.isArray(c.aliases) ? { aliases: c.aliases } : {}), src: c };
  }

  /*
   * The groups of commands ({ page, list }, in their order with no words) that answer `query`, in the order the menu
   * lists them, as the menu of the agent named `agentName` matches:
   *   Codex          each group's commands that slash-match.js codexScore gives a score by their title (`titleOf`, the
   *                  title a Codex page shows them by), Codex's id for them (`idOf`, else their name) or any of their
   *                  `searchAliases`, the best first and then by title
   *   any other      as Claude Code's panel (slash-match.js claudeMenu): the agent's commands by name, as the panel
   *                  lists its slash commands, a page command of a section of its own (`section`) in that section after
   *                  the page's others; with words the groups, and the sections in a group, in the order of their best
   *                  command
   */
  /* The title a Codex page shows a command by (`titleOf`), else its name. */
  const codexTitle = (c, titleOf) => (typeof titleOf === 'function' && titleOf(c)) || c.name;
  const byCodexTitle = (titleOf) => (a, b) => (codexTitle(a, titleOf) < codexTitle(b, titleOf) ? -1 : codexTitle(a, titleOf) > codexTitle(b, titleOf) ? 1 : 0);
  /* A command's score for `words` as Codex's matcher gives it (slash-match.js codexScore): by its title and by Codex's
     id for it, as Codex scores its commands, the id the one the page gives (`idOf`, a speed's service-tier:<tier>) or
     slash-match.js CODEX_IDS has, else the command's name; also by any of its `searchAliases` and the `more` names given.
     Codex searches its Goal by the words with "goo…" taken as "go", so that "/gooal" still finds it. */
  function codexScoreOf(c, words, titleOf, more = [], idOf = null) {
    const M = matchOf();
    const given = typeof idOf === 'function' ? idOf(c) : '';
    const id = (typeof given === 'string' && given) || (Object.prototype.hasOwnProperty.call(M.CODEX_IDS, c.name) ? M.CODEX_IDS[c.name] : '') || c.name;
    const asked = c.name === 'goal' ? words.replace(/^go+(?=a?l?$)/i, 'go') : words;
    return M.codexScore(asked, [codexTitle(c, titleOf), id, ...(Array.isArray(c.searchAliases) ? c.searchAliases : []), ...more]);
  }

  function matchGroups(groups, query, { agentName, titleOf, idOf } = {}) {
    const M = matchOf();
    const words = String(query || '').trim();
    if (agentName === CODEX) {
      if (!words) return groups;
      const byTitle = byCodexTitle(titleOf);
      return groups.map((g) => ({ ...g, list: g.list.map((c) => ({ c, s: codexScoreOf(c, words, titleOf, [], idOf) })).filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || byTitle(a.c, b.c)).map((x) => x.c) }));
    }
    const sections = [];
    groups.forEach((g, at) => {
      const items = g.list.map(asClaude);
      if (!g.page) items.sort((a, b) => a.label.localeCompare(b.label));
      const own = new Map([['', []]]);
      for (const it of items) {
        const s = typeof it.src.section === 'string' ? it.src.section : '';
        if (!own.has(s)) own.set(s, []);
        own.get(s).push(it);
      }
      for (const [s, list] of own) sections.push([`${at}:${s}`, list]);
    });
    const found = M.claudeMenu(sections, query);
    const order = [];
    for (const [key] of found) {
      const at = Number(key.slice(0, key.indexOf(':')));
      if (!order.includes(at)) order.push(at);
    }
    return order.map((at) => ({ ...groups[at], list: found.filter(([key]) => key.startsWith(`${at}:`)).flatMap(([, list]) => list.map((it) => it.src)) }));
  }

  /* Whether the slash menu lights its first row (`items` as slashItems gives them) for the words typed after the "/"
     before the user moves the highlight: always as Codex's menu does; as Claude Code's panel does elsewhere, only when
     that row is a good match for the words (slash-match.js claudeGood), none for no words, and none while the box
     holds other words (`around`, slashAround). A row of one of the panel's actions is also a good match by the name it
     shows and the action's other names, as the panel matches it (/general lights Extension settings). */
  function slashLit(items, query, { agentName, around = false } = {}) {
    const first = Array.isArray(items) ? items[0] : null;
    if (!first || typeof first.name !== 'string') return false;
    if (agentName === CODEX) return true;
    if (around) return false;
    const q = String(query || '');
    const good = matchOf().claudeGood;
    if (good(q, asClaude(first))) return true;
    const action = first.panel && first.action ? Object.values(CLAUDE_ACTIONS).find((a) => a.id === first.action) : null;
    return !!action && good(q, { label: String(first.label || action.label), aliases: action.aliases || [] });
  }

  /* The commands that answer a query, as matchGroups orders the agent's commands; the menu scrolls through all of them,
     as Claude Code's panel lists every command. */
  function filterCommands(commands, query, limit = COMMANDS_SHOWN, how = {}) {
    const [g] = matchGroups([{ page: false, list: named(commands) }], query, how);
    return g ? g.list.slice(0, limit) : [];
  }

  /* The page's commands and the agent's for `query`, matched as the agent's menu matches (matchGroups, with `how`); an
     agent's command hides the page's of its name, except one the page marks `over`, which stands in for the agent's (a
     command of Claude Code's terminal that its program does not run for a chat page). A Claude Code conversation's
     are laid out as its panel's command menu (claudePanel). */
  /* A page command marked `filterOnly` (/help, /workflows) shows only once words are typed after the slash, as on
     Claude Code's panel. */
  /* One marked `unlisted` is never listed: it runs only typed in full (chat.js bareOver), as Claude Code's panel takes
     /login and /logout where it offers neither. */
  /* On a Claude Code page, a page command that is one of the panel's actions does not hide the agent's command of its
     name: the panel lists both, the action in its section and the program's command under Slash Commands, which runs
     the page's once sent (chat.js bareOver). */
  function slashItems(agent, given, query, how = {}) {
    const page = named(given).filter((c) => c.unlisted !== true);
    const over = new Set(named(page).filter((c) => c.over === true).map((c) => c.name.toLowerCase()));
    const beside = how.agentName === CLAUDE ? new Set([...over].filter((n) => !!panelAction(n, CLAUDE))) : new Set();
    const theirs = named(agent).filter((c) => !over.has(c.name.toLowerCase()) || beside.has(c.name.toLowerCase()));
    const taken = new Set(theirs.map((c) => c.name.toLowerCase()).filter((n) => !beside.has(n)));
    const typed = !!String(query || '').trim();
    const own = named(page).filter((c) => !taken.has(c.name.toLowerCase()) && (typed || c.filterOnly !== true));
    /* The menu of an OpenCode conversation, and of any other on a page of the panel look (`look` 'panel': an
       Antigravity one's), is laid out as a Claude Code one's, as the command menu of Claude Code's panel; a
       Codex one's in that panel's sections too, with Codex's own commands in a section of their own (codexPanel),
       without those Codex lists only in an empty box while the box (`box`) holds a message's words (codexDraft). */
    if (how.agentName === CODEX) {
      const kept = (list) => (codexDraft(how.box) ? list.filter((c) => !CODEX_EMPTY_ONLY.includes(c.name)) : list);
      return codexPanel(kept(theirs), kept(own), query, how);
    }
    if (how.agentName === CLAUDE || how.agentName === OPENCODE || how.look === 'panel') return claudePanel(theirs, own, query, how.agentName, { afterSlash: how.afterSlash === true });
    return matchGroups([{ page: true, list: own }, { page: false, list: theirs }], query, how)
      .flatMap((g) => g.list.slice(0, COMMANDS_SHOWN).map((c) => ({ ...c, page: g.page })));
  }

  /*
   * The sections of Claude Code's command menu in its panel's new look, in their order, and the page's commands that
   * are actions of that panel, which the menu lists by their names without a slash: by the page command's name, the
   * action's id, its name (`label`), the description it is searched by, the words beside it in the menu (`note`), its
   * section and its place there; `filterOnly` for one listed only once words are typed. On a Claude Code page typed
   * words are matched as in the panel: against each row as the panel registers it, in the section it is
   * registered in (`raw`, when that differs from the section it is listed in), by its registered name (`rawLabel`) and
   * its id (`searchId`, when that differs from the id the page uses). A `slashRow` is also listed as a slash command
   * once words are typed: in `section` by `id` (/login beside Switch account), else under Slash Commands.
   */
  const CLAUDE = 'Claude Code';
  const OPENCODE = 'OpenCode';
  const ANTIGRAVITY = 'Antigravity';
  const CLAUDE_SECTIONS = Object.freeze(['Context', 'Session', 'Model', 'Customize', 'Settings', 'Account', 'Slash Commands', 'Support']);
  const SLASH_SECTION = 'Slash Commands';
  const CLAUDE_ACTIONS = Object.freeze({
    attach: { id: 'attach-file', label: 'Attach file', description: 'Upload a file to include in your message', section: 'Context', place: 0 },
    mention: { id: 'mention-file', label: 'Mention file from this project', description: 'Reference a project file with @mention', section: 'Context', place: 1 },
    rewind: { id: 'rewind', label: 'Rewind', description: 'Restore code and conversation to an earlier point', note: 'Code and conversation', section: 'Session', place: 0, raw: 'Context' },
    bookmarks: { id: 'bookmarks', label: 'Bookmarks', description: 'Show your bookmarked responses beside the session', note: 'Saved responses', section: 'Session', place: 1, raw: 'Context' },
    export: { id: 'export-conversation', label: 'Export session', description: 'Copy the session as plain text or save it to a file', note: 'Copy or save as text', section: 'Session', place: 2, raw: 'Context' },
    /* Listed once the host offers a 'clear' command of the page's, which starts a new session in the page's place. */
    clear: { id: 'clear-conversation', label: 'Clear session', description: 'Start a new session', note: 'Start a new session', section: 'Session', place: 3, only: CLAUDE, raw: 'Context' },
    new: { id: 'new-conversation', label: 'New session', description: 'Open a new session in a new tab or the sidebar', section: 'Session', place: 4, filterOnly: true, raw: 'Context' },
    history: { id: 'resume-conversation', label: 'Resume session', description: 'Continue a previous session', section: 'Session', place: 5, filterOnly: true, raw: 'Context' },
    model: { id: 'model', label: 'Switch model', description: 'Change the AI model', section: 'Model', place: 0 },
    /* The page's /effort, listed while the model takes an effort: the level in use after its name and the levels as a
       slider at the right of its row (chat.js panelRow). */
    effort: { id: 'effort-level', label: 'Effort', description: 'Set how hard the model tries', section: 'Model', place: 1, only: CLAUDE, sortPriority: 0 },
    ultracode: { id: 'ultracode', label: 'Ultracode', description: 'Run dynamic workflows on every task (this session only)', note: 'Run workflows', section: 'Model', place: 3 },
    thinking: { id: 'toggle-thinking', label: 'Thinking', description: 'Toggle extended thinking mode', section: 'Model', place: 4 },
    'switch-models': { id: 'switch-models-on-flag', label: 'Switch models when a message is flagged',
      description: 'When safeguards flag a message, automatically switch to a different model to keep chatting. When off, your session will pause instead.', section: 'Model', place: 6 },
    mcp: { id: 'mcp-config', label: 'MCP servers', description: 'Configure Model Context Protocol servers', note: 'Connected tools', section: 'Customize', place: 0 },
    plugin: { id: 'plugins', label: 'Plugins', aliases: ['Manage plugins'], rawLabel: 'Manage plugins', description: 'Install, enable, or disable plugins', section: 'Customize', place: 1,
      slashRow: { filterOnly: true, description: 'Install, enable, or disable plugins' } },
    'browse-slash-commands': { id: 'browse-slash-commands', label: 'Slash commands', description: 'Browse slash commands', section: 'Customize', place: 2 },
    hooks: { id: 'hooks-config', label: 'Hooks', description: 'View and edit hooks', section: 'Customize', place: 3 },
    instructions: { id: 'instructions', label: 'Instructions', description: 'Edit CLAUDE.md files', note: 'CLAUDE.md files', section: 'Customize', place: 4 },
    memory: { id: 'memory', label: 'Memory', description: 'View and manage what Claude remembers about this project', note: 'What Claude remembers', section: 'Customize', place: 5 },
    'output-style': { id: 'output-style', label: 'Output styles', description: 'Change response formatting style', note: 'Response format', section: 'Customize', place: 6 },
    permissions: { id: 'permission-rules', label: 'Permissions', description: 'View and edit permission rules', section: 'Customize', place: 7 },
    sandbox: { id: 'sandbox', label: 'Sandbox', description: 'View and change how commands are sandboxed', note: 'Limits for commands', section: 'Customize', place: 8, searchId: 'sandbox-settings' },
    /* Listed once the host offers the page a 'terminal' command, which opens the agent's program in a terminal: on
       an OpenCode or a Codex page in that agent's words (AGENT_WORDS). */
    terminal: { id: 'slash_command_terminal', label: 'Open Claude in Terminal', description: 'Open a new Claude instance in the Terminal', section: 'Customize', place: 9 },
    /* Named in the menu as the panel's new look names it, and found by the name the panel registers it by. */
    'extension-settings': { id: 'general-config', label: 'Extension settings', aliases: ['General config'], rawLabel: 'General config', description: 'Open extension settings', section: 'Settings', place: 0 },
    focus: { id: 'toggle-focus-view', label: 'Focus view', description: "Show only your prompts and Claude's responses", note: 'Hide tool calls', section: 'Settings', place: 1 },
    /* Listed while the host offers its 'chrome' command, which it does while the program offers Claude in Chrome to the
       account (src/host/claude-chrome.js); it opens the Claude in Chrome dialog. */
    chrome: { id: 'chrome-settings', label: 'Claude in Chrome', description: 'Open Claude in Chrome settings', section: 'Settings', place: 3, raw: 'Customize' },
    usage: { id: 'account-usage', label: 'Account and usage', description: 'View account info and usage', section: 'Account', place: 0, raw: 'Model' },
    /* Listed while the host offers its 'login' and 'logout' commands, which it does while Claude Code signs in to an
       Anthropic account (src/host/claude-account.js accountActionsOffered). */
    login: { id: 'login', label: 'Switch account', description: 'Sign in to Claude with another account', section: 'Account', place: 1, only: CLAUDE, raw: 'Settings',
      slashRow: { filterOnly: true, id: 'login-alias', section: 'Account', unlessTheirs: true } },
    logout: { id: 'logout', label: 'Sign out', description: 'Sign out of Claude on this computer', section: 'Account', place: 2, only: CLAUDE, raw: 'Settings',
      slashRow: { filterOnly: true, id: 'logout-alias', section: 'Account', unlessTheirs: true } },
    status: { id: 'status', label: 'Status', description: 'Version, session, account, model and server details', note: 'Version, model, servers', section: 'Support', place: 0, raw: 'Customize' },
    docs: { id: 'help-docs', label: 'View help docs', description: 'Open help documentation', section: 'Support', place: 1, searchId: 'slash_command_help' },
    /* The host's /feedback, which it offers but where a turn said the organization refuses feedback; the panel leaves
       it out of a menu filtered by words typed in the box (`unfiltered`), and lists /feedback under Slash Commands
       too (`slash`). */
    feedback: { id: 'report-problem', label: 'Report a problem', description: 'Send feedback to Anthropic or report a bug', section: 'Support', place: 3, only: CLAUDE,
      sortPriority: 0, unfiltered: true, slash: true },
  });

  /* The words another agent's page uses for an action instead of the panel's, where the panel's name Claude Code's own
     things: an OpenCode or Codex conversation's instructions are its AGENTS.md and an Antigravity one's its GEMINI.md,
     an OpenCode conversation's Export session writes Markdown, as OpenCode's own export does (session-export.js), an
     Antigravity one's saves the conversation as Markdown to a file (the host's /export), and Codex's Status shows what
     Codex's /status does. An OpenCode page's MCP servers are those its configuration sets, with no state, and its Permissions are the
     rules saved by Allow in this project, which it can remove (src/host/opencode-store.js). An Antigravity page's MCP
     servers are what Show MCP Servers lists for it, which changes none of them (src/host/mcp-servers.js). */
  /* Open in Terminal on those pages names the agent's program and says that it opens a new session of it, not this
     conversation. */
  const AGENT_WORDS = Object.freeze({
    [OPENCODE]: Object.freeze({ instructions: Object.freeze({ description: 'Edit AGENTS.md files', note: 'AGENTS.md files' }),
      export: Object.freeze({ description: 'Copy the session as Markdown or save it to a file', note: 'Copy or save as Markdown' }),
      mcp: Object.freeze({ description: 'List and add Model Context Protocol servers', note: 'Configured servers' }),
      permissions: Object.freeze({ description: 'View and remove saved permission rules' }),
      terminal: Object.freeze({ label: 'Open new opencode session in Terminal', description: 'Open a new opencode session in the Terminal, not this conversation' }) }),
    [ANTIGRAVITY]: Object.freeze({ instructions: Object.freeze({ description: 'Edit GEMINI.md files', note: 'GEMINI.md files' }),
      export: Object.freeze({ description: 'Save the session as Markdown to a file', note: 'Save as Markdown' }),
      mcp: Object.freeze({ description: 'List Model Context Protocol servers', note: 'Configured servers' }) }),
    [CODEX]: Object.freeze({ instructions: Object.freeze({ description: 'Edit AGENTS.md files', note: 'AGENTS.md files' }),
      status: Object.freeze({ description: 'Show chat ID, context usage, and rate limits', note: 'Chat ID, context, rate limits' }),
      terminal: Object.freeze({ label: 'Open new Codex session in Terminal', description: 'Open a new Codex session in the Terminal, not this chat' }) }),
  });

  /* The commands on a Codex conversation's page that match an action of Claude Code's panel, keyed by the page
     command's name: a new conversation and the folder's others (the host runs both for every agent's page), the export
     and the help, the folder's instructions file, this extension's settings, the conversation's status and Codex
     opened anew in a terminal. Every other command is Codex's own. */
  const CODEX_SHARED = Object.freeze(['new', 'history', 'export', 'instructions', 'extension-settings', 'status', 'docs', 'terminal']);
  /* The section of a Codex conversation's menu with Codex's own commands, where the panel has its slash commands. */
  const CODEX_SECTION = 'Codex';
  /* The title Codex's composer gives its Goal row for the words typed after the slash (`query`): Goal with as many o's
     as were typed, while the words run from "go" up to a whole "goal" ("goo" and "gooal" both give Gooal); else null,
     and the row keeps its title. */
  function goalTitle(query) {
    const m = /^g(o+)(?:a?$|al(?=$| ))/i.exec(String(query || '').trimStart());
    return m ? `G${'o'.repeat(m[1].length)}al` : null;
  }
  /*
   * A Codex conversation's page's commands and Codex's (`own`, `theirs`) as Claude Code's command menu lays them out in
   * its new look: those of CODEX_SHARED under their actions' sections, by the actions' names and the words beside them
   * (in Codex's words for Codex's own things, AGENT_WORDS), New and Resume session once words are typed; every other
   * command under CODEX_SECTION, which a Codex page draws as Codex's composer draws its rows, the page's and Codex's
   * own in one list by title, as Codex lists its commands. The words typed are matched as Codex's matcher matches them
   * (codexScoreOf, with the page's ids `idOf`), an action also by its names in the panel; each section then keeps the
   * commands that answer them, the best first and a tie by title, as Codex orders its one list, and the sections come
   * in the order of their best command, as the panel orders them.
   */
  function codexPanel(theirs, own, query, { titleOf, idOf } = {}) {
    const words = String(query || '').trim();
    const sections = CLAUDE_SECTIONS.map((s) => (s === SLASH_SECTION ? CODEX_SECTION : s));
    const agentWords = AGENT_WORDS[CODEX];
    /* Each command with `page` already, so that it is scored and ordered by the title and the id the page shows it by
       (a speed's, which only a page command has). */
    const entries = [];
    for (const c of own) {
      const a = CODEX_SHARED.includes(c.name) ? CLAUDE_ACTIONS[c.name] : null;
      if (a && a.filterOnly && !words) continue;
      entries.push({ c: { ...c, page: true }, page: true, a });
    }
    for (const c of theirs) entries.push({ c: { ...c, page: false }, page: false, a: null });
    const sectionOf = (x) => (x.a ? x.a.section : CODEX_SECTION);
    const item = (x) => {
      if (!x.a) {
        /* Not the Goal row that stands for Persistent mode, which Codex's composer titles Goal whatever the words. */
        const shown = x.c.name === 'goal' && x.c.persistent !== true ? goalTitle(words) : null;
        return { ...x.c, page: x.page, section: CODEX_SECTION, ...(shown ? { displayTitle: shown } : {}) };
      }
      const note = Object.prototype.hasOwnProperty.call(agentWords, x.c.name) ? agentWords[x.c.name].note : x.a.note;
      const label = (Object.prototype.hasOwnProperty.call(agentWords, x.c.name) && agentWords[x.c.name].label) || x.a.label;
      return { ...x.c, page: true, section: x.a.section, panel: true, action: x.a.id, label, ...(note ? { note } : {}) };
    };
    const byTitle = byCodexTitle(titleOf);
    if (!words) {
      return sections.flatMap((s) => {
        const list = entries.filter((x) => sectionOf(x) === s);
        list.sort(s === CODEX_SECTION ? (p, q) => byTitle(p.c, q.c) : (p, q) => p.a.place - q.a.place);
        return list.slice(0, COMMANDS_SHOWN).map(item);
      });
    }
    const better = (p, q) => q.s - p.s || byTitle(p.c, q.c);
    const scored = entries.map((x) => ({ ...x, s: codexScoreOf(x.c, words, titleOf, x.a ? [x.a.label, ...(x.a.aliases || [])] : [], idOf) })).filter((x) => x.s > 0);
    const groups = sections.map((s, at) => {
      const list = scored.filter((x) => sectionOf(x) === s);
      list.sort(better);
      return { at, list, best: list.reduce((m, x) => Math.max(m, x.s), 0) };
    }).filter((g) => g.list.length);
    groups.sort((p, q) => q.best - p.best || p.at - q.at);
    return groups.flatMap((g) => g.list.slice(0, COMMANDS_SHOWN).map(item));
  }

  /*
   * The page's commands and the agent's (`own`, `theirs`) as Claude Code's command menu lists them in its new look:
   * the page's commands that are actions of its panel under their sections, by their names, the others with the agent's
   * under Slash Commands by name; with words, as slash-match.js claudeMenu filters and orders sections. Each item is the
   * command with `page`, `section` and `panel`, and for an action its `action` id, its `label` and its `note`, in the
   * words of the agent named `agentName` where it has its own (AGENT_WORDS).
   */
  /* The panel's action that page command `name` is on the page of the agent named `agentName`, or null. */
  function panelAction(name, agentName) {
    const found = Object.prototype.hasOwnProperty.call(CLAUDE_ACTIONS, name) ? CLAUDE_ACTIONS[name] : null;
    return found && (!found.only || found.only === agentName) ? found : null;
  }

  function claudePanel(theirs, own, query, agentName = CLAUDE, { afterSlash = false } = {}) {
    const words = String(query || '').trim();
    /* Words typed after a slash (`afterSlash`: in the box, or after one in the menu's field) leave out an action marked
       `unfiltered` (Report a problem), as the panel's menu leaves it out then. */
    const unfiltered = !!words && afterSlash;
    const bySection = new Map(CLAUDE_SECTIONS.map((name) => [name, []]));
    for (const c of own) {
      const a = panelAction(c.name, agentName);
      if (a && a.filterOnly && !words) continue;
      /* An action the panel lists as a slash command too has that row under Slash Commands as well; one the host marks
         `slashOnly` that row alone (/feedback where the organization refuses feedback). */
      if (a && a.slash) bySection.get(SLASH_SECTION).push({ c, page: true, a: null });
      if (a && ((a.unfiltered && unfiltered) || (a.slash && c.slashOnly === true))) continue;
      bySection.get(a ? a.section : SLASH_SECTION).push({ c, page: true, a });
    }
    for (const c of theirs) bySection.get(SLASH_SECTION).push({ c, page: false, a: null });
    if (agentName === CLAUDE && words) return claudeWords(bySection, theirs, query, words);
    /* An action is found by its panel's other names; on another agent's page also by the command's own (/undo for
       /rewind) and the page command's name, which its own menu found it by (/history for Resume session). On a Claude
       Code page the command's own names are only for typing in full (slashEnter, chat.js bareOver), as the panel's
       actions have no others: the program's command of the name is listed beside the action instead. */
    const namesOf = (x) => [...(x.a.aliases || []), ...(agentName === CLAUDE ? [] : [...(Array.isArray(x.c.aliases) ? x.c.aliases : []), x.c.name])];
    const agentWords = Object.prototype.hasOwnProperty.call(AGENT_WORDS, agentName) ? AGENT_WORDS[agentName] : {};
    const wordsOf = (x) => ({ ...x.a, ...(Object.prototype.hasOwnProperty.call(agentWords, x.c.name) ? agentWords[x.c.name] : {}) });
    const entry = (x) => (x.a ? { label: (typeof x.c.toggle === 'boolean' && x.c.label) || wordsOf(x).label, id: x.a.id, description: wordsOf(x).description,
      ...(namesOf(x).length ? { aliases: namesOf(x) } : {}), ...(typeof x.a.sortPriority === 'number' ? { sortPriority: x.a.sortPriority } : {}), src: x }
      : { ...asClaude(x.c), src: x });
    const sections = [...bySection].map(([name, list]) => {
      const entries = list.map(entry);
      if (name === SLASH_SECTION) entries.sort((p, q) => p.label.localeCompare(q.label));
      else entries.sort((p, q) => p.src.a.place - q.src.a.place);
      return [name, entries];
    }).filter(([, list]) => list.length);
    return matchOf().claudeMenu(sections, query).flatMap(([section, list]) => list.slice(0, COMMANDS_SHOWN).map(({ label, src: x }) => {
      const alias = x.a ? '' : aliasTyped(x.c, words);
      return {
        ...x.c, page: x.page, section, panel: true,
        ...(x.a ? { action: x.a.id, label, ...(wordsOf(x).note ? { note: wordsOf(x).note } : {}) } : {}),
        ...(alias ? { aliasTyped: alias } : {}),
      };
    }));
  }

  /* For each section Claude Code's panel registers rows in, the ids of those rows in the panel's order:
     Context's first three before the rest, Bookmarks after Rewind, Settings' account rows first and Model's in a fixed
     order; the rest as the panel registers them. Slash Commands it keeps by name. */
  const CLAUDE_RAW_ORDER = Object.freeze({
    Context: ['attach-file', 'mention-file', 'clear-conversation', 'rewind', 'bookmarks', 'export-conversation', 'new-conversation', 'resume-conversation'],
    Model: ['model', 'effort-level', 'effort-auto', 'ultracode', 'toggle-thinking', 'switch-models-on-flag', 'account-usage'],
    Customize: ['output-style', 'mcp-config', 'hooks-config', 'permission-rules', 'status', 'sandbox-settings', 'browse-slash-commands', 'memory', 'instructions', 'plugins',
      'slash_command_terminal', 'chrome-settings'],
    Settings: ['login', 'login-alias', 'logout', 'logout-alias', 'general-config', 'toggle-focus-view'],
    Support: ['slash_command_help', 'report-problem'],
  });
  const CLAUDE_RAW_SECTIONS = Object.freeze(['Context', 'Model', 'Customize', 'Settings', SLASH_SECTION, 'Support']);

  /*
   * A Claude Code page's command menu for `words` typed (claudePanel's `bySection`, the rows of each section of the new
   * look, and the agent's commands `theirs`), listed in the panel's order for typed words (slash-match.js
   * claudeMenuRegrouped). Each row is searched in the section it is registered in, an action by its registered name and
   * id only, then listed in its section of the new look under its name there, with the registered name as a second
   * name (Plugins, Manage plugins). A `slashRow` row sits in its `section` with no words beside it (/login in Account),
   * or under Slash Commands with its `description` (/plugin); one with `unlessTheirs` only while the agent has no
   * command of that name.
   */
  function claudeWords(bySection, theirs, query, words) {
    const programs = new Set(named(theirs).map((c) => c.name.toLowerCase()));
    const rows = [];
    for (const [section, list] of bySection) for (const x of list) rows.push({ x, group: section });
    for (const x of bySection.get('Account').concat(bySection.get('Customize'))) {
      const r = x.a && x.a.slashRow;
      if (!r || (r.unlessTheirs && programs.has(x.c.name.toLowerCase()))) continue;
      rows.push({ x: { c: x.c, page: true, a: null, slashRow: r, of: x.a }, group: r.section || SLASH_SECTION });
    }
    const entry = ({ x, group }) => {
      if (x.slashRow) {
        const raw = x.slashRow.section ? x.of.raw || x.of.section : SLASH_SECTION;
        return { raw, entry: { label: `/${x.c.name}`, id: x.slashRow.id || `slash-command-${x.c.name}`, description: x.slashRow.description || x.of.description, group, src: x } };
      }
      if (!x.a) return { raw: SLASH_SECTION, entry: { ...asClaude(x.c), group, src: x } };
      const label = (typeof x.c.toggle === 'boolean' && x.c.label) || x.a.label;
      return { raw: x.a.raw || x.a.section, entry: { label: x.a.rawLabel || label, id: x.a.searchId || x.a.id, description: x.a.description,
        ...(x.a.note ? { hint: x.a.note } : {}), ...(typeof x.a.sortPriority === 'number' ? { sortPriority: x.a.sortPriority } : {}), group,
        ...(x.a.rawLabel ? { shown: { label, aliases: [x.a.rawLabel] } } : {}), src: x } };
    };
    const raw = new Map(CLAUDE_RAW_SECTIONS.map((name) => [name, []]));
    for (const r of rows.map(entry)) raw.get(raw.has(r.raw) ? r.raw : SLASH_SECTION).push(r.entry);
    const sections = [...raw].map(([name, list]) => {
      const order = CLAUDE_RAW_ORDER[name];
      const at = (e) => { const i = order ? order.indexOf(e.id) : -1; return i < 0 ? Infinity : i; };
      return [name, name === SLASH_SECTION ? list.sort((p, q) => p.label.localeCompare(q.label)) : list.sort((p, q) => at(p) - at(q))];
    });
    return matchOf().claudeMenuRegrouped(sections, query).flatMap(([section, list]) => list.slice(0, COMMANDS_SHOWN).map(({ label, src: x }) => {
      if (x.slashRow) {
        return { ...x.c, page: true, section, panel: true,
          ...(x.slashRow.section ? { action: x.slashRow.id, label } : x.slashRow.description ? { description: x.slashRow.description } : {}) };
      }
      const alias = x.a ? '' : aliasTyped(x.c, words);
      return {
        ...x.c, page: x.page, section, panel: true,
        ...(x.a ? { action: x.a.id, label, ...(x.a.note ? { note: x.a.note } : {}) } : {}),
        ...(alias ? { aliasTyped: alias } : {}),
      };
    }));
  }

  /* The alias the panel writes after the command's name ("/clear (reset)"), or ''. */
  function aliasTyped(c, words) {
    const q = String(words || '').toLowerCase().replace(/^\//, '');
    if (!q || !Array.isArray(c.aliases) || String(c.name || '').toLowerCase().startsWith(q)) return '';
    return c.aliases.find((a) => typeof a === 'string' && a.toLowerCase().startsWith(q)) || '';
  }

  /* What Enter does with the slash menu open, as in Claude Code's panel and Codex's composer: `{ pick }`, the row lit
     (`index`: the one the user moved the highlight to, else the first when slashLit lights it), or with none lit a
     page command (`page`) whose whole name or one of its other names (`aliases`: /undo for /rewind, /continue for
     Resume session) was typed, which runs here; else `{ send: true }`, the text goes as typed, or with no words after
     the slash `{ stay: true }`, nothing happens and the menu stays. So a command the menu matches only by its
     description, which it does not light, does not run in place of the words. With `fills`, on a
     page where taking an agent's command only puts it in the box, the agent's command lit and typed in full goes as
     typed instead, so that the agent runs it. With none lit while the box holds other words (`around`, slashAround)
     the text goes as typed, as Claude Code's panel sends it. */
  function slashEnter({ items, index, query, fills = false, around = false }) {
    const list = Array.isArray(items) ? items : [];
    const q = String(query || '').toLowerCase();
    const named = (c) => c.name.toLowerCase() === q || (Array.isArray(c.aliases) && c.aliases.some((a) => typeof a === 'string' && a.toLowerCase() === q));
    const lit = list[index];
    if (lit) return fills && !lit.page && typeof lit.name === 'string' && named(lit) ? { send: true } : { pick: index };
    if (around) return { send: true };
    const exact = q ? list.findIndex((c) => c && c.page && typeof c.name === 'string' && named(c)) : -1;
    if (exact >= 0) return { pick: exact };
    return q ? { send: true } : { stay: true };
  }

  /* Up and Down in the message box go through the messages sent before, as in Claude Code's panel: `history` the texts,
     oldest first; `at` the one shown (history.length for none); `text` the box's text; `caret` where the caret is.
     They act while the box is empty or still shows the message recalled, Up from the box's first line and Down from its
     last. Returns { at, text } of what to show, or null to leave the key to the box (with the text the user was typing
     shown again after the newest). */
  function historyStep({ history, at, text, caret, dir, draft = '' }) {
    const list = (Array.isArray(history) ? history : []).filter((t) => typeof t === 'string' && t.trim());
    const t = String(text || '');
    const shown = at >= 0 && at < list.length ? list[at] : null;
    if (t && t !== shown) return null;
    const pos = typeof caret === 'number' ? caret : t.length;
    if (dir < 0 && t.slice(0, pos).includes('\n')) return null;
    if (dir > 0 && t.slice(pos).includes('\n')) return null;
    const from = shown === null ? list.length : at;
    const next = from + (dir < 0 ? -1 : 1);
    if (next < 0 || (dir < 0 && !list.length)) return null;
    if (next >= list.length) return shown === null ? null : { at: list.length, text: draft };
    return { at: next, text: list[next] };
  }

  /* Whether keydown `e` is the platform's Select All: Cmd+A on a Mac (`mac`), Ctrl+A elsewhere, with no other
     modifier, as every box of the pages reads it (edit-keys.js selectAllKey). VS Code's webview sends every key on to
     the window, and Select All comes back from there as a select all of the page's own a few milliseconds later; a key
     typed in that moment, as an @ typed at once into a box just emptied, was selected by it and replaced by the next
     key. So the message box lets the browser select its words and keeps this key from going further. */
  function selectAllKey(e, mac) {
    return editKeysOf().selectAllKey(e, mac);
  }

  /* Whether keydown `e` is the Undo that removes a Pasted text card just added, as Claude Code's panel reads it: Ctrl+Z
     or Cmd+Z, not both and with no other modifier, on any system. */
  function undoPasteKey(e) {
    if (!e || e.isComposing || e.keyCode === 229 || e.altKey || e.shiftKey || !!e.ctrlKey === !!e.metaKey) return false;
    return e.keyCode === 90;
  }

  /* What keydown `e` does to the box's own history, with VS Code's bindings: 'undo' for Cmd+Z on a Mac (`mac`) and
     Ctrl+Z elsewhere; 'redo' for the same with Shift, and for Ctrl+Y off a Mac. A Codex page (`codex`) also takes Cmd+Y
     on a Mac for redo, as Codex's composer does. '' for any other key, and while an input method composes. As every
     box of the pages reads it (edit-keys.js historyKey). */
  function historyKey(e, mac, codex = false) {
    return editKeysOf().historyKey(e, mac, codex);
  }

  /* The Pasted text cards that Undo can still take off: `marks` maps a card's id to the box's words just after the
     paste. A card stays as long as the box holds those words and the card is attached; none stays once
     something else was attached after them (`last`, the id of the newest attachment; `held`, the ids of the Pasted
     text cards still attached). Returns a new Map. */
  function pasteMarks(marks, { text = '', last = null, held = [] } = {}) {
    const out = new Map();
    if (!(marks instanceof Map) || !marks.has(last)) return out;
    const have = new Set(held);
    for (const [id, words] of marks) if (words === text && have.has(id)) out.set(id, words);
    return out;
  }

  /* The single edit that turns the box's text `from` into `to`: { start, end, insert }, the part of `from` that is
     replaced and its replacement, leaving out the text the two share at the start and at the end and never splitting a
     surrogate pair; null when the two are the same. */
  function boxEdit(from, to) {
    const a = String(from == null ? '' : from);
    const b = String(to == null ? '' : to);
    if (a === b) return null;
    const max = Math.min(a.length, b.length);
    let s = 0;
    while (s < max && a.charCodeAt(s) === b.charCodeAt(s)) s++;
    if (s > 0 && s < a.length && /[\uD800-\uDBFF]/.test(a.charAt(s - 1))) s--;
    let e = 0;
    while (e < max - s && a.charCodeAt(a.length - 1 - e) === b.charCodeAt(b.length - 1 - e)) e++;
    if (e > 0 && /[\uDC00-\uDFFF]/.test(a.charAt(a.length - e))) e--;
    return { start: s, end: a.length - e, insert: b.slice(s, b.length - e) };
  }

  /* Whether the context ring stays hidden: a share of the window `pct` (null while not known) at or below
     `threshold`, a percentage; never with a threshold of 0. */
  function belowThreshold(pct, threshold) {
    const t = Number(threshold) || 0;
    return t > 0 && (pct == null || pct <= t);
  }

  /* The permission mode Shift+Tab moves to, as in Claude Code's panel: the one after `current` among `values`, round to
     the first; null with fewer than two. */
  function nextMode(values, current) {
    const list = (Array.isArray(values) ? values : []).filter((v) => typeof v === 'string' && v);
    if (list.length < 2) return null;
    const i = list.indexOf(current);
    return list[(i + 1) % list.length];
  }

  /* A file reference being typed: `@` at the start or after a space, then no space up to the caret. */
  function atToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /(^|\s)@([^\s@]*)$/.exec(t.slice(0, at));
    if (!m) return null;
    return { start: at - m[2].length - 1, end: at, query: m[2] };
  }

  /* Replaces the token with `insert` and a space (unless one follows already); returns the new text and caret. */
  function insertToken(text, token, insert) {
    const t = String(text || '');
    const rest = t.slice(token.end);
    const add = rest.startsWith(' ') ? insert : `${insert} `;
    return { text: t.slice(0, token.start) + add + rest, caret: token.start + add.length };
  }

  /* Whether `token` stands in `text` as a word of its own: followed by the end, a space or a punctuation mark. */
  function hasToken(text, token) {
    if (!token) return false;
    for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + 1)) {
      const after = text.charAt(i + token.length);
      if (after === '' || /[\s.,;:!?)]/.test(after)) return true;
    }
    return false;
  }

  /* The picked files still named in the text, once each: as their `token` (@<rel>, or @<rel>#L3-5 for lines of a file
     that the editor added), or as @<rel>. */
  function filesInText(text, files) {
    const t = String(text || '');
    const seen = new Set();
    const out = [];
    for (const f of Array.isArray(files) ? files : []) {
      if (!f || !f.rel) continue;
      const token = f.token || `@${f.rel}`;
      const key = `${f.path}#${f.startLine || 0}-${f.endLine || 0}`;
      if (seen.has(key)) continue;
      if (hasToken(t, token)) { seen.add(key); out.push(f); }
    }
    return out;
  }

  /* The range { start, end } of the whole slash command the box's text starts with, one of `names` followed by a space
     ("/compact" in "/compact keep it short"), or null. The box highlights it like a file picked with @, as the Claude
     Code panel's box highlights a command it took. */
  function commandRange(text, names) {
    const m = /^\/([^\s/]+)(?=\s)/.exec(String(text || ''));
    if (!m) return null;
    const known = new Set((Array.isArray(names) ? names : []).filter((n) => typeof n === 'string' && n));
    return known.has(m[1]) ? { start: 0, end: m[0].length } : null;
  }

  /* Where the picked files are named in `text`, for the marks drawn under them: [{ start, end }] in order, not
     overlapping, for each token (as filesInText finds them) that starts the text or follows a space. */
  function mentionRanges(text, files) {
    const t = String(text || '');
    const out = [];
    for (const f of Array.isArray(files) ? files : []) {
      if (!f || !f.rel) continue;
      const token = f.token || `@${f.rel}`;
      for (let i = t.indexOf(token); i >= 0; i = t.indexOf(token, i + 1)) {
        const after = t.charAt(i + token.length);
        if ((i === 0 || /\s/.test(t.charAt(i - 1))) && (after === '' || /[\s.,;:!?)]/.test(after))) out.push({ start: i, end: i + token.length });
      }
    }
    out.sort((a, b) => a.start - b.start || b.end - a.end);
    const kept = [];
    for (const r of out) if (!kept.length || r.start >= kept[kept.length - 1].end) kept.push(r);
    return kept;
  }

  /* Puts the tokens of `refs` into `text` at `caret` (the end when it is not a number), each set off by spaces;
     returns the new text and caret. */
  function insertRefs(text, caret, refs) {
    const t = String(text || '');
    const at = typeof caret === 'number' && caret >= 0 && caret <= t.length ? caret : t.length;
    const tokens = (Array.isArray(refs) ? refs : []).map((r) => r && r.token).filter(Boolean);
    if (!tokens.length) return { text: t, caret: at };
    const before = t.slice(0, at);
    const after = t.slice(at);
    const lead = before && !/\s$/.test(before) ? ' ' : '';
    const add = `${lead}${tokens.join(' ')}${after.startsWith(' ') ? '' : ' '}`;
    return { text: before + add + after, caret: at + add.length };
  }

  /* The box's text with `draft` added after it, a blank line between. */
  function appendDraft(text, draft) {
    const t = String(text || '');
    const d = String(draft || '');
    if (!d) return t;
    if (!t.trim()) return d;
    /* A box VS Code restored with that draft already holds it. */
    if (t.trim() === d.trim()) return t;
    return `${t.replace(/\s+$/, '')}\n\n${d}`;
  }

  /* The box's text once Edit on a Claude Code page's queued message puts back `words`, as the Claude Code panel puts
     them back: the words, then on the next line what the box held; only the words while the box holds nothing but
     spaces or the same words. */
  function putBack(text, words) {
    const t = String(text || '');
    const w = String(words || '');
    return !t.trim() || t.trim() === w.trim() ? w : [w, t].filter(Boolean).join('\n');
  }

  /* The action for a key in the message box: 'accept' the list's item, 'send', or null for the default (such as a new line).
     With `ctrlEnter`, Enter makes a new line and Ctrl or Cmd with Enter sends. With `modsPick` (the lists of Claude
     Code's panel work this way), Ctrl or Cmd with Enter takes the open list's item as Enter does; without it, the key
     sends. */
  function enterAction({ key, shiftKey = false, ctrlKey = false, metaKey = false, composing = false, menu = false, ctrlEnter = false, modsPick = false } = {}) {
    if (composing) return null;
    if (menu && ((key === 'Enter' && !shiftKey && (modsPick || (!ctrlKey && !metaKey))) || key === 'Tab')) return 'accept';
    if (key !== 'Enter') return null;
    if (ctrlEnter) return ctrlKey || metaKey ? 'send' : null;
    return shiftKey ? null : 'send';
  }

  /* The permission modes the mode pill offers, from OpenCode's mode option ({ value, values }) or none, and whether
     edits are allowed without asking: { entries: [{ value, name, description }], value }. Build is offered twice, as
     Ask before edits (its own value) and Edit automatically (AUTO); plan and any other mode once each, with OpenCode's
     value. With `bypass`, OpenCode runs without this extension's permission rules, so build is offered once (BYPASS),
     by the name OpenCode gives its build agent: its own rules may still ask, so it takes no Claude Code name. */
  const ASK = 'build';
  const AUTO = 'build:auto';
  const BYPASS = 'build:bypass';
  function permissionModes(modeOption, autoEdit, bypass = false) {
    const values = modeOption && Array.isArray(modeOption.values) ? modeOption.values.filter((v) => v && typeof v.value === 'string') : [];
    const current = modeOption && typeof modeOption.value === 'string' ? modeOption.value : '';
    const build = values.find((v) => v.value === 'build');
    const entries = bypass
      ? [{ value: BYPASS, name: 'Build', description: 'OpenCode\'s own permission rules apply; by default, its build agent runs tools without asking' }]
      : [
        { value: ASK, name: 'Ask before edits', description: 'Each file edit waits for your answer' },
        { value: AUTO, name: 'Edit automatically', description: 'Edits of files in this folder are allowed without asking; commands still ask' },
      ];
    for (const v of values) {
      if (v === build) continue;
      entries.push({ value: v.value, name: v.value === 'plan' ? 'Plan' : v.name || v.value, description: v.description || '' });
    }
    const onBuild = !values.length || !current || current === 'build';
    const value = onBuild ? (bypass ? BYPASS : autoEdit ? AUTO : ASK) : current;
    return { entries, value };
  }

  /* A model's name and the line under it, from the agent's description of it, as Claude Code's model list splits a
     description of the form "<name> · <details>": under the name only the details, and the name takes the version the
     description's head adds to it. Any other description is the line as it is. */
  const ONE_M = / (?:\(1M context\)|with 1M context)$/;
  function modelWords(name, description) {
    const n = String(name || ''), d = String(description || '');
    const at = d.indexOf(' \u00b7 ');
    if (at < 0 || d.slice(0, at).includes('$')) return { name: n, details: d };
    const head = d.slice(0, at), base = n.replace(ONE_M, ''), h = head.replace(ONE_M, '');
    if (base && h.startsWith(base) && /^(?: [\d.]+)?$/.test(h.slice(base.length))) return { name: n.replace(base, () => h), details: d.slice(at + 3) };
    return { name: n, details: d };
  }

  /* A Claude Code conversation's permission modes as Claude Code's panel names them, each with the line it puts under
     its name, in the engine's order. The engine lists Bypass permissions only where it can be chosen: while the setting
     that allows it is on, or while it is the mode. `values` are the mode option's values ({ value, name }). */
  const CLAUDE_MODES = Object.freeze({
    default: ['Manual', 'Asks before edits and most commands'],
    acceptEdits: ['Accept edits', 'Edits and deletes project files without asking'],
    plan: ['Plan', 'Explores and presents a plan before editing'],
    auto: ['Auto', 'Runs what it judges lower-risk, blocks the rest, rarely asks'],
    dontAsk: ['Don\u2019t ask', 'Denies actions that need approval'],
    bypassPermissions: ['Bypass permissions', 'Runs even dangerous commands without asking'],
  });
  function claudeModes(values) {
    return (Array.isArray(values) ? values : []).filter((v) => v && typeof v.value === 'string')
      .map((v) => (CLAUDE_MODES[v.value] ? { value: v.value, name: CLAUDE_MODES[v.value][0], description: CLAUDE_MODES[v.value][1] } : { ...v }));
  }
  /* The modes the mode option says cannot be chosen here (its `unavailable`: [{ value, name, reason }], such as auto mode
     turned off in Claude Code's settings), by the names Claude Code's panel gives them, each with its reason as its
     line; one among the option's values is not among them. */
  function offModes(option) {
    const o = option && typeof option === 'object' ? option : {};
    const listed = new Set((Array.isArray(o.values) ? o.values : []).map((v) => v && v.value));
    return (Array.isArray(o.unavailable) ? o.unavailable : []).filter((u) => u && typeof u.value === 'string' && u.value && !listed.has(u.value))
      .map((u) => ({ value: u.value, name: CLAUDE_MODES[u.value] ? CLAUDE_MODES[u.value][0] : String(u.name || u.value), description: String(u.reason || '') }));
  }

  /*
   * The pill under the message box for what the editor offers, `ctx` being { selection, file }, each null or { key,
   * label, ... }: { item: { kind, ...ctx entry }, goes } or null. In order of preference it shows the
   * selection while `settings.selection` is on, the open file while `settings.file` is on, or a selection the user may add; `goes`
   * says whether it goes with the message; leaving it out of this message puts its key in `dropped`. A selection added
   * already (its key in `pinned`) stays on the pill as `pinned`, and does not go along a second time.
   */
  function contextPill(ctx, settings, dropped, pinned) {
    const c = ctx || {};
    const s = settings || {};
    const has = (set, k) => !!set && typeof set.has === 'function' && set.has(k);
    if (c.selection && c.selection.key && has(pinned, c.selection.key)) return { item: { kind: 'selection', ...c.selection }, goes: false, pinned: true };
    const sel = c.selection && c.selection.key ? { kind: 'selection', ...c.selection } : null;
    const file = c.file && c.file.key ? { kind: 'file', ...c.file } : null;
    if (sel && s.selection) return { item: sel, goes: !has(dropped, sel.key) };
    if (file && s.file) return { item: file, goes: !has(dropped, file.key) };
    /* With both settings off nothing is offered, as on Claude Code's panel. */
    return null;
  }

  /* The editor item that goes with a message automatically (contextPill's item while it goes), or null. */
  function autoContext(ctx, settings, dropped, pinned) {
    const p = contextPill(ctx, settings, dropped, pinned);
    return p && p.goes ? p.item : null;
  }

  /* What the pill's tooltip says it shows `agent` (the name in the placeholder: Claude, OpenCode), as the Claude Code
     panel's new look words it: a selection's lines of its file ("Showing Claude lines 3–5 of rules.py", "line 3" for
     one), or that the file in the editor is open ("Showing Claude that rules.py is open"). */
  function contextTip(item, agent) {
    const it = item || {};
    const name = String(it.name || it.label || '');
    if (it.kind !== 'selection' || !(it.startLine > 0)) return `Showing ${agent} that ${name} is open`;
    const end = it.endLine > it.startLine ? it.endLine : it.startLine;
    return end === it.startLine ? `Showing ${agent} line ${it.startLine} of ${name}` : `Showing ${agent} lines ${it.startLine}–${end} of ${name}`;
  }

  /* The keys that bring the editor's selection into the message box (package.json's focusInput keybindings), as the
     Claude Code panel names them: Alt+Y on Windows, ⌘ Esc on a Mac, Ctrl+Esc elsewhere. */
  function mentionKeys(platform) {
    const p = String(platform || '');
    if (p.startsWith('Win')) return 'Alt+Y';
    if (/Mac|iPhone|iPad|iPod/.test(p)) return '⌘ Esc';
    return 'Ctrl+Esc';
  }

  /* The words after the idle placeholder, as the Claude Code panel's new look has them, only while the page does not
     have the keyboard: with lines selected in the editor, "Ctrl+Esc to mention selection"; else, once a message has
     been sent from the page (`sent`), "Ctrl+Esc to focus"; '' otherwise. */
  function focusHint({ selection, pageFocused, platform, sent } = {}) {
    if (pageFocused) return '';
    if (selection) return `${mentionKeys(platform)} to mention selection`;
    return sent ? `${mentionKeys(platform)} to focus` : '';
  }

  /* Splits a name on the editor's pill or on a card over the message box into [start, end] as the Claude Code panel's
     new look does, so that a narrow pill or card cuts the first part short and keeps the last: the end being the
     extension (one of up to 7 letters or digits, with a short part before it as in .tar.gz, or the number or version
     right before its dot as in shot-2.png or notes-v2.md), with what follows it in such a name (a line or lines, as in
     #12 or #12-20, ", cell 3" or " (cells)"), when at least 5 characters are left before it; otherwise the whole name
     is the start and the end is ''. */
  const NAME_END = /(?:\.([\w-]{1,4}\.)|(v?\d{1,3}\.)|\.)([\p{L}\p{N}]{1,7}(?:#\d{1,6}(?:-\d{1,6})?|, cell \d{1,9}| \(cells\))?)$/u;
  function nameParts(name) {
    const whole = String(name || '');
    const m = NAME_END.exec(whole);
    const end = m ? m.slice(1).join('') : '';
    const cut = whole.length - end.length >= 5 ? whole.length - end.length : whole.length;
    return [whole.slice(0, cut), whole.slice(cut)];
  }

  /* A card's name over a message box, as the Claude Code panel's new look writes it, made with `make(tag, cls, text)`
     (the page's own element maker): an .att-name of the name itself, or, when it has an end that nameParts keeps, an
     .att-name of three parts: the whole name for a screen reader alone (data-whole-name, which the style sheet gives
     as the alternative text of its empty content), and the first part and the end, which a screen reader does not
     read, so that a card too narrow for the name cuts the first part short and keeps the end. Its text is the name in
     every case. */
  function attName(make, name) {
    const whole = String(name == null ? '' : name);
    const [start, end] = nameParts(whole);
    if (!end) return make('span', 'att-name', whole);
    const said = make('span', 'att-name-said');
    said.setAttribute('data-whole-name', whole);
    const first = make('span', 'att-name-start', start);
    const last = make('span', 'att-name-end', end);
    first.setAttribute('aria-hidden', 'true');
    last.setAttribute('aria-hidden', 'true');
    const box = make('span', 'att-name');
    box.append(said, first, last);
    return box;
  }

  /* Gives each card of `row`, a row of cards over a message box, at least 14em and 16px where that adds no line to the
     row, as the Claude Code panel's new look widens its pills over the box (data-wide-chips, which the row's style
     sheet reads); else each card takes its share of the row. It reads the row's layout, so a row not drawn (one in a
     test's stand-in page, without toggleAttribute) is left as it is. */
  function widenCards(row) {
    if (!row || typeof row.toggleAttribute !== 'function') return;
    row.removeAttribute('data-wide-chips');
    const height = row.scrollHeight;
    row.setAttribute('data-wide-chips', '');
    row.toggleAttribute('data-wide-chips', row.scrollHeight <= height);
  }
  /* Keeps widenCards(row) true to the row: as its cards come and go, and in the frame after its width or its font size
     change, once for each row. Widening the cards changes the row's height, which the page's other ResizeObservers
     watch through the box, and a change made while an observer delivers would leave theirs for the frame after with a
     "ResizeObserver loop completed with undelivered notifications" error (as claude-standing-bars.js has it). A card
     added scrolls the row to its end, where the new card is, as the Claude Code panel's new look follows its pills;
     the row drawn again with as many cards or fewer keeps its scroll. A row in a page without ResizeObserver and
     MutationObserver is left to its style sheet. */
  const fittedRows = typeof WeakSet === 'function' ? new WeakSet() : null;
  function fitCardRow(row) {
    const win = row && row.ownerDocument ? row.ownerDocument.defaultView : null;
    if (!win || !fittedRows || typeof win.ResizeObserver !== 'function' || typeof win.MutationObserver !== 'function' || fittedRows.has(row)) return;
    fittedRows.add(row);
    const later = typeof win.requestAnimationFrame === 'function' ? (fn) => win.requestAnimationFrame(fn) : (fn) => fn();
    /* Its width with its scrollbar, so that a scrollbar coming or going as its lines do does not make it measure
       itself again. */
    let was = '';
    new win.ResizeObserver(() => {
      const now = `${row.offsetWidth} ${win.getComputedStyle(row).fontSize}`;
      if (now !== was) { was = now; later(() => widenCards(row)); }
    }).observe(row);
    new win.MutationObserver((changes) => {
      widenCards(row);
      const added = (changes || []).reduce((n, c) => n + c.addedNodes.length - c.removedNodes.length, 0);
      if (added > 0) row.scrollTop = row.scrollHeight;
    }).observe(row, { childList: true });
    widenCards(row);
  }

  /* On a Claude Code page, the model pill's tooltip, worded as in the panel's new look: "Switch model or effort" while
     the pill shows an effort (`effort`), else "Switch model", with a name in brackets after it: `address`, the full
     name of a model the pill shows as a Bedrock profile's id, or else, while the pill has a line of its own (`ownRow`),
     the pill's own name. */
  function modelPillTip(name, ownRow, { address = '', effort = true } = {}) {
    const words = effort ? 'Switch model or effort' : 'Switch model';
    const named = address || (ownRow ? name : '');
    return named ? `${words} (${named})` : words;
  }

  /* Whether Claude Code's prompt suggestion stands in the empty, idle message box, as the Claude Code panel decides: not
     while the editor has lines selected and the page does not have the keyboard, when the box offers the keys that
     bring the selection in instead (focusHint). */
  function suggestionShows({ suggestion, busy, selection, pageFocused } = {}) {
    return !busy && !!suggestion && !(selection && !pageFocused);
  }

  /* Base64 of a data: URL and its type, or null for anything that is not an image. */
  function imageOfDataUrl(url) {
    const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(String(url || ''));
    return m ? { mediaType: m[1], data: m[2], bytes: Math.floor(m[2].length * 3 / 4) } : null;
  }

  /* What a file attached from the computer is, as Claude Code's panel (2.1.347) tells by its type and name: 'image' for
     the four image types it sends as images, 'pdf', 'text' for a text type, one of the code and configuration types in
     TEXT_TYPES, an extension in TEXT_EXTENSIONS or a name in TEXT_NAMES (a README, a Makefile), and 'unsupported' for
     any other, which the page then reads the start of (readsAsText). */
  const ATTACH_IMAGE_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
  const TEXT_TYPES = Object.freeze(['application/json', 'application/xml', 'application/javascript', 'application/typescript',
    'application/x-javascript', 'application/x-typescript', 'application/x-yaml', 'application/yaml', 'application/x-sh',
    'application/x-shellscript', 'application/sql', 'application/graphql', 'application/toml', 'application/x-toml']);
  const TEXT_EXTENSIONS = new Set(['json', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'config', 'env', 'properties', 'js',
    'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'mts', 'cts', 'py', 'pyw', 'rb', 'go', 'rs', 'java', 'kt', 'kts', 'scala', 'c', 'h', 'cpp',
    'hpp', 'cc', 'cxx', 'cs', 'fs', 'fsx', 'swift', 'php', 'pl', 'pm', 'lua', 'r', 'jl', 'ex', 'exs', 'erl', 'hrl', 'clj', 'cljs',
    'cljc', 'elm', 'hs', 'ml', 'mli', 'v', 'sv', 'vhd', 'vhdl', 'asm', 's', 'html', 'htm', 'xhtml', 'xml', 'svg', 'css', 'scss',
    'sass', 'less', 'vue', 'svelte', 'astro', 'sh', 'bash', 'zsh', 'fish', 'ps1', 'psm1', 'psd1', 'bat', 'cmd', 'csv', 'tsv',
    'sql', 'graphql', 'gql', 'prisma', 'md', 'mdx', 'markdown', 'rst', 'txt', 'text', 'rtf', 'tex', 'latex', 'org', 'adoc',
    'asciidoc', 'makefile', 'cmake', 'gradle', 'dockerfile', 'containerfile', 'vagrantfile', 'rakefile', 'gemfile', 'podfile',
    'fastfile', 'brewfile', 'procfile', 'lock', 'sum', 'log', 'diff', 'patch', 'gitignore', 'gitattributes', 'editorconfig',
    'prettierrc', 'eslintrc', 'babelrc', 'npmrc', 'nvmrc', 'yarnrc']);
  const TEXT_NAMES = Object.freeze(['license', 'readme', 'changelog', 'authors', 'contributors', 'copying']);
  function attachKind(type, name) {
    const t = String(type || '').toLowerCase();
    const n = String(name || '').toLowerCase();
    if (ATTACH_IMAGE_TYPES.includes(t)) return 'image';
    if (t === 'application/pdf') return 'pdf';
    if (t.startsWith('text/') || TEXT_TYPES.includes(t)) return 'text';
    const ext = n.split('.').pop();
    if ((ext && TEXT_EXTENSIONS.has(ext)) || TEXT_NAMES.includes(n)) return 'text';
    return 'unsupported';
  }
  /* How much of a file of another type the page reads to tell whether it is text, as Claude Code's panel does. */
  const SNIFF_BYTES = 65536;
  /* Whether `bytes`, the start of a file, is text as Claude Code's panel tells it: decoded as UTF-16 by its byte order
     mark, else as UTF-8, with no byte that does not decode, at least one character and no NUL. */
  function readsAsText(bytes) {
    const b = bytes instanceof Uint8Array ? bytes.subarray(0, SNIFF_BYTES) : new Uint8Array(0);
    const code = b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : 'utf-8';
    try {
      const s = new TextDecoder(code, { fatal: true }).decode(b, { stream: true });
      return s !== '' && !s.includes('\0');
    } catch (_) { return false; }
  }

  /* The PDF and text files a message may carry (src/engines/contract.js DocumentAttachment): how many, how large each,
     and how large together, in bytes. */
  const MAX_DOCUMENTS = 8;
  const MAX_DOCUMENT_BYTES = 32 * 1024 * 1024;
  const MAX_DOCUMENTS_BYTES = 64 * 1024 * 1024;
  /* The names a note about files gives, as Claude Code's panel writes them: up to three, then how many more. */
  function namesShown(names) {
    const list = (Array.isArray(names) ? names : []).map((n) => String(n || 'a file'));
    return list.length <= 3 ? list.join(', ') : `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`;
  }
  /* Why files and images `names` were not attached to a message that has no room for them beside what it holds: its
     agent takes at most `takes.attachBytes` bytes of them together (an OpenCode page's, whose own server's events
     carry a message whole, and over 10 MB end its connection to that server: src/opencode/index.js MAX_MESSAGE_BYTES),
     the agent named `takes.agent`. */
  function overMessageNote(names, takes = {}) {
    const mb = Math.round((Number(takes.attachBytes) || 0) / 104857.6) / 10;
    const agent = String(takes.agent || 'This agent');
    return `Couldn’t attach ${namesShown(names)} because a message’s files and images can be at most ${mb} MB together for ${agent}, which loses the connection to its server on a larger one.`;
  }
  /* Why a message of `bytes` bytes, its words, files and images together, is not sent where its agent (`takes.agent`)
     takes at most `takes.attachBytes`: the words src/opencode/index.js tooLargeError gives for one it refuses. */
  function tooLargeNote(bytes, takes = {}) {
    const mb = (n) => Math.round((Number(n) || 0) / 104857.6) / 10;
    return `This message comes to ${mb(bytes)} MB with its files and images, more than the ${mb(takes.attachBytes)} MB ${String(takes.agent || 'this agent')} takes: on a larger one it loses the connection to its server. Send fewer or smaller files.`;
  }
  /* The note for files the page did not attach, '' for none. `empty` and `unsupported` are said as Claude Code's panel
     says them, with its list of the file kinds that work cut down to those this agent takes (`takes`: { images, pdf,
     text, anyFile, files, attachBytes, agent }, where `files` means the agent reads files named with an @ and `anyFile`
     that it takes files of any type).
     The documents over the limits above are in `tooMany`, `tooLarge` and `overTotal`, those over the limit of the
     message as a whole in `overMessage` (overMessageNote), and `more` holds the page's own sentences for images over its
     limits, each said once. */
  function attachRefusal({ empty = [], unsupported = [], tooMany = [], tooLarge = [], overTotal = [], overMessage = [], more = [] } = {}, takes = {}) {
    const they = (list) => (list.length === 1 ? 'it’s' : 'they’re');
    const docs = takes.anyFile ? 'files' : takes.pdf && takes.text ? 'PDF and text files' : takes.pdf ? 'PDF files' : 'text files';
    const works = [...(takes.images ? ['PNG', 'JPG', 'GIF', 'WebP'] : []), ...(takes.pdf ? ['PDF'] : []), ...(takes.text ? ['common text files'] : [])];
    if (works.length && !takes.text) works[works.length - 1] += ' files';
    const listed = works.length < 3 ? works.join(' and ') : `${works.slice(0, -1).join(', ')}, and ${works[works.length - 1]}`;
    const notes = [];
    if (empty.length) notes.push(`Couldn’t attach ${namesShown(empty)} because ${they(empty)} empty. Add content and try again.`);
    if (unsupported.length) {
      const only = works.length ? ` Only ${listed} work.` : ' This agent takes no files from your computer.';
      notes.push(`Couldn’t attach ${namesShown(unsupported)}.${only} You can ${takes.files ? 'use @ for a file in this project, or ' : ''}type its full path.`);
    }
    if (tooMany.length) notes.push(`Couldn’t attach ${namesShown(tooMany)} because a message can have at most ${MAX_DOCUMENTS} ${docs}.`);
    if (tooLarge.length) notes.push(`Couldn’t attach ${namesShown(tooLarge)} because ${they(tooLarge)} larger than ${MAX_DOCUMENT_BYTES / 1048576} MB.`);
    if (overTotal.length) notes.push(`Couldn’t attach ${namesShown(overTotal)} because the ${docs} of a message can be at most ${MAX_DOCUMENTS_BYTES / 1048576} MB together.`);
    if (overMessage.length) notes.push(overMessageNote(overMessage, takes));
    notes.push(...new Set((Array.isArray(more) ? more : []).filter((s) => typeof s === 'string' && s)));
    return notes.join(' ');
  }
  /* The banner at the top of the message box that says which files were left out, as Claude Code's panel keeps it:
     `state` { text, fromFiles }, text what it shows ('' when hidden) and fromFiles the note of the files added last.
     `note` is the note of the files just added, '' when all of them went in, as when a message is sent: a note
     replaces what the banner shows, and none takes the banner away while it still shows the note of the add before. */
  function leftOutBanner(state, note) {
    const s = state && typeof state === 'object' ? state : {};
    const was = typeof s.text === 'string' ? s.text : '';
    const fresh = typeof note === 'string' ? note : '';
    return { text: fresh || (was === (s.fromFiles || '') ? '' : was), fromFiles: fresh };
  }
  /* A notice split as Claude Code's panel shows it, its first sentence brighter: [head, rest], the head ending at the
     first period or colon followed by a space (looked for from the eighth character to the ninetieth, then anywhere),
     with that space after a period that ends a sentence (not one after vs, e.g, i.e, etc or cf); the whole notice the
     head where it has no such end. */
  function noticeHead(text) {
    const t = String(text || '');
    const r = /^(?:“[^]*”)?(?:[^]{8,90}?[:.](?=\s)|[^]*?[:.](?=\s)|[^]*)/.exec(t)[0];
    const sentence = r.endsWith('.') && t[r.length] === ' ' && !/\b(?:vs|e\.g|i\.e|etc|cf)\.$/.test(r);
    const at = r.length + (sentence ? 1 : 0);
    return [t.slice(0, at), t.slice(at)];
  }
  /* Whether a document of `size` bytes fits beside `held`, the sizes of those the message has, and, where the agent
     takes at most `room.max` bytes of files and images in a message together, beside the `room.images` bytes of its
     images: 'tooMany', 'tooLarge', 'overTotal', 'overMessage' or '' when it fits. */
  function documentFits(size, held, room = {}) {
    const list = Array.isArray(held) ? held : [];
    const docs = list.reduce((s, n) => s + (Number(n) || 0), 0);
    if (list.length >= MAX_DOCUMENTS) return 'tooMany';
    if (Number(size) > MAX_DOCUMENT_BYTES) return 'tooLarge';
    if (docs + Number(size) > MAX_DOCUMENTS_BYTES) return 'overTotal';
    const max = room && Number(room.max) > 0 ? Number(room.max) : 0;
    if (max && docs + (Number(room.images) || 0) + Number(size) > max) return 'overMessage';
    return '';
  }

  /* The largest image a message carries, in bytes: the window's line to the conversation host carries a message whole,
     and holds 8 such images with MAX_DOCUMENTS_BYTES of files (src/agent-host/wire.js FRAME_MAX). A larger one is made
     smaller on the page (fitImage) before it goes in. */
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  /* The most of an image's file the extension reads for Attach file and Files and folders, which the page then makes
     smaller: as much as a message carries of files. A larger one is left out by its size alone. */
  const IMAGE_READ_MAX = MAX_DOCUMENTS_BYTES;
  /* The longest side a picture is drawn at when it is made smaller, by the agent of the page, as that agent's own
     program makes a large image smaller: Claude Code to 2000 pixels on its longest side, OpenCode to fit 2000 by 2000
     with at most 5 MiB of base64 (its image service's defaults). Codex and Antigravity are given the image at its own
     size, made smaller only as far as MAX_IMAGE_BYTES needs, and Codex makes it smaller again as it needs. */
  const IMAGE_FITS = Object.freeze({
    'Claude Code': Object.freeze({ side: 2000 }),
    OpenCode: Object.freeze({ side: 2000, bytes: 5 * 1024 * 1024 * 3 / 4 }),
  });
  /* What an image added to the message of `agent`'s page may come to: { bytes, side }, at most MAX_IMAGE_BYTES and,
     where the agent takes a limited amount of files and images in a message, at most `room`, what is left of it; `side`
     0 where any side does. */
  function imageFit(agent, room = Infinity) {
    const f = Object.prototype.hasOwnProperty.call(IMAGE_FITS, agent) ? IMAGE_FITS[agent] : {};
    const r = Number(room);
    return { bytes: Math.max(0, Math.floor(Math.min(MAX_IMAGE_BYTES, f.bytes || Infinity, Number.isNaN(r) ? Infinity : r))), side: f.side || 0 };
  }
  /* The shortest side a picture is made smaller to: Claude may misread one under 200 pixels (the vision guide's
     Limitations). */
  const FIT_LEAST_SIDE = 200;
  /* The encodings tried at each size, best first: the image's own type where the page can write it (PNG for a GIF),
     then JPEG at falling quality, as Claude Code does with a picture still too large once resized. */
  const FIT_QUALITIES = Object.freeze([0.9, 0.8, 0.7]);
  function fitTypes(type) {
    const own = type === 'image/jpeg' || type === 'image/webp' ? type : 'image/png';
    return [...(own === 'image/jpeg' ? [] : [[own, own === 'image/webp' ? FIT_QUALITIES[0] : undefined]]), ...FIT_QUALITIES.map((q) => ['image/jpeg', q])];
  }
  /*
   * `file` as a message may carry it under `fit` (imageFit): the file itself where it is no larger than fit.bytes, else
   * a smaller picture of it, drawn with its longest side at most fit.side and then smaller still, each size tried in
   * the encodings of fitTypes(), until one is no larger than fit.bytes. A Promise of { file, width, height } for the
   * picture made ({ file } for the file itself), or { why }: 'unread' when the page cannot read it as an image, 'size'
   * when none of the sizes down to FIT_LEAST_SIDE is small enough.
   *   tools   { decode(file) → a Promise of a picture { width, height, close() }, encode(picture, width, height, type,
   *           quality) → a Promise of a Blob or null, File }: imageTools() on the page
   */
  async function fitImage(file, fit, tools) {
    const bytes = Number(fit && fit.bytes) || 0;
    if (!file || !(file.size > bytes)) return { file };
    let pic = null;
    try { pic = await tools.decode(file); } catch (_) { pic = null; }
    if (!pic || !(pic.width > 0) || !(pic.height > 0)) return { why: 'unread' };
    try {
      const long = Math.max(pic.width, pic.height);
      let scale = fit.side > 0 ? Math.min(1, fit.side / long) : 1;
      const types = fitTypes(file.type);
      for (;;) {
        const width = Math.max(1, Math.round(pic.width * scale));
        const height = Math.max(1, Math.round(pic.height * scale));
        let least = Infinity;
        for (const [type, quality] of types) {
          let blob = null;
          try { blob = await tools.encode(pic, width, height, type, quality); } catch (_) { blob = null; }
          if (!blob || !(blob.size > 0)) continue;
          if (blob.size <= bytes) return { file: new tools.File([blob], file.name || 'image.png', { type: blob.type || type }), width, height };
          least = Math.min(least, blob.size);
        }
        /* No encoding came out at all: the page cannot draw the picture. */
        if (least === Infinity) return { why: 'unread' };
        if (Math.max(width, height) <= FIT_LEAST_SIDE) return { why: 'size' };
        /* The next size down, by how much the smallest encoding was over (the bytes go about with the area), and at
           least a quarter smaller, so that a few sizes reach FIT_LEAST_SIDE. */
        const next = scale * Math.min(0.75, Math.max(0.5, Math.sqrt(bytes / least) * 0.95));
        scale = Math.max(next, FIT_LEAST_SIDE / long);
      }
    } finally {
      if (typeof pic.close === 'function') pic.close();
    }
  }
  /* What fitImage() draws and writes pictures with on a page, from its window `win`: the browser's own decoder, and a
     canvas the size of the picture made, drawn with its smoothest scaling, on white for a JPEG. */
  function imageTools(win) {
    return {
      decode: (file) => win.createImageBitmap(file),
      encode: (pic, width, height, type, quality) => {
        const canvas = typeof win.OffscreenCanvas === 'function' ? new win.OffscreenCanvas(width, height)
          : Object.assign(win.document.createElement('canvas'), { width, height });
        const g = canvas.getContext('2d');
        if (!g) return Promise.resolve(null);
        if (type === 'image/jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, width, height); }
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(pic, 0, 0, width, height);
        return typeof canvas.convertToBlob === 'function' ? canvas.convertToBlob({ type, quality }) : new Promise((resolve) => canvas.toBlob(resolve, type, quality));
      },
      File: win.File,
    };
  }
  /* The page's words for an image it left out: one it could not read, one it could not make as small as `bytes`, and
     one Attach file did not read for its size (IMAGE_READ_MAX). */
  const megabytes = (n) => `${Math.round((Number(n) || 0) / 10485.76) / 100} MB`;
  const IMAGE_WORDS = Object.freeze({
    unread: (name) => `${name || 'That file'} could not be read as an image.`,
    unfit: (name, bytes) => `${name || 'The image'} could not be made smaller than ${megabytes(bytes)} and was not added.`,
    unpicked: (name) => `${name || 'The image'} is larger than ${megabytes(IMAGE_READ_MAX)} and was not added.`,
  });

  /* How soon a drag of files that came in without Shift has to leave for the page to take it that VS Code took the drag,
     and how seldom the page then says to hold Shift, as Claude Code's panel tells it. */
  const SHIFT_HINT_MS = 500;
  const SHIFT_HINT_EVERY_MS = 5000;
  /*
   * Watches a page's drags for one VS Code takes away because Shift is not held: VS Code keeps a drag of files from a
   * page that does not hold Shift, and the page sees the drag come in and then leave the window at once. moved(e) takes
   * each dragenter and dragover, left(e) each dragleave, e being { type, shiftKey, relatedTarget, files }, `files`
   * whether the drag carries files (from the system or VS Code's own); ended() a drop, a dragend or a pointer move.
   * left() is true when the page is to say to hold Shift: the drag came in without Shift, left the window (no
   * relatedTarget) within SHIFT_HINT_MS of coming in, and the page has not said so in the last SHIFT_HINT_EVERY_MS.
   * `now` gives the time in milliseconds.
   */
  function shiftHint({ now = () => Date.now() } = {}) {
    let since = null;
    let said = -Infinity;
    return {
      moved(e) {
        if (!e || !e.files) return;
        if (e.type === 'dragenter' && e.relatedTarget == null) since = null;
        since = e.shiftKey ? null : since == null ? now() : since;
      },
      left(e) {
        if (!e || e.relatedTarget != null) return false;
        const t = now();
        const says = since != null && t - since < SHIFT_HINT_MS && t - said > SHIFT_HINT_EVERY_MS;
        since = null;
        if (says) said = t;
        return says;
      },
      ended() { since = null; },
    };
  }
  /* What the page of agent `agent` (its name) says to hold Shift in. Unlike the Claude Code panel's words ("Hold Shift
     while dragging"), it says to start the drag first: Shift held before the mouse button goes down is a Shift-click to
     Finder, which changes a selection of several files before the drag begins. */
  const shiftHintWords = (agent) => `Start dragging, then hold Shift to drop files into ${String(agent || '').trim() || 'Claude Code'}`;
  /* What a screen reader is told of the files `names` just attached, as the Claude Code panel tells it; '' for none. */
  const attachedWords = (names) => {
    const list = (Array.isArray(names) ? names : []).map((n) => String(n || '').trim()).filter(Boolean);
    return list.length ? `Attached ${list.join(', ')}` : '';
  };

  /* The base64 of `text` as UTF-8. */
  function base64Of(text) {
    const bytes = new TextEncoder().encode(String(text));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  /* A text an editor command attaches (`att` { name, text }: a notebook cell, the problems at a place, a failed test)
     as one of the message's documents, as Claude Code's panel attaches it: a text file of that name holding the text,
     marked `editor` to go as a text attached from the editor (src/engines/claude/attachments.js); null for one with
     no name or no text, or whose text a document of the message (`held`, as the page keeps them) holds already. */
  function editorDocument(att, held) {
    const name = att && typeof att.name === 'string' ? att.name.slice(0, 200) : '';
    const text = att && typeof att.text === 'string' ? att.text : '';
    if (!name || !text.trim() || (Array.isArray(held) ? held : []).some((d) => d && d.editor === true && d.text === text)) return null;
    const data = base64Of(text);
    return { kind: 'text', name, mediaType: 'text/plain', data, size: new TextEncoder().encode(text).length, text, editor: true };
  }
  /* A long paste goes with the message as a Pasted text attachment, as on Claude Code's panel: the characters a
     message's words may have, the fewest a paste so taken has, and how long or how many lines make a paste long. */
  const PASTE_LIMIT = 50000;
  const PASTE_MIN = 20;
  const PASTE_LONG = 800;
  const PASTE_LINES = 2;
  const PASTE_NAME = 'Pasted text';
  /* Whether a paste of `text` into a box of `box` characters, `selected` of them selected (which the paste replaces),
     goes as a Pasted text attachment, as Claude Code's panel decides: a paste over PASTE_LIMIT characters, or a long one
     (over PASTE_LONG characters or PASTE_LINES line breaks) of at least PASTE_MIN that would take the box past
     PASTE_LIMIT. Line breaks count as one character and the paste is trimmed first. */
  function pasteAttaches({ box = 0, selected = 0, text = '' } = {}) {
    const t = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
    if (t.length > PASTE_LIMIT) return true;
    const long = t.length > PASTE_LONG || (t.match(/\n/g) || []).length > PASTE_LINES;
    return (Number(box) || 0) - (Number(selected) || 0) + t.length > PASTE_LIMIT && t.length >= PASTE_MIN && long;
  }
  /* What Claude Code's panel says of a paste that would take a message past its limit, in UTF-8 bytes of the words and
     the pastes together (`bytes`, those of a selection the paste replaces left out), where `contextWindow` is the
     model's window in tokens (none for 200,000): nothing is added. '' when it fits. */
  function pasteTooLarge(bytes, contextWindow) {
    const window = Math.min(Number(contextWindow) > 0 ? Number(contextWindow) : Infinity, 200000);
    const limit = Math.max(window - 50000, 50000);
    const n = Number(bytes) || 0;
    return n > limit ? `That paste is ${Math.ceil((n - limit) / 1000)} KB over the limit of ${Math.floor(limit / 1000)} KB for this message · nothing was added, paste less or @-mention a file` : '';
  }

  /* The rows of "+" on a page other than Codex's, as on Claude Code's panel: Attach file for files from the computer,
     which attaches an image, a PDF or a text file as what it is (where the agent takes that kind) and leaves out any
     other file as a dropped one is left out, and
     Mention file, which starts an @ in the box, where the agent reads files; then Browse the web, which puts @browser
     in the box, where the conversation offers Claude in Chrome (`browser`, media/claude-chrome.js); then Sketch's row
     (`sketch`, media/sketch.js addRow), where the page offers Sketch now; `sketch` is false elsewhere, such as on the
     sidebar's home page. */
  function addMenu({ images = false, files = false, pdf = false, text = false, browser = false, sketch = false } = {}) {
    const out = [];
    if (images || files || pdf || text) out.push({ id: 'upload', name: 'Attach file', hint: 'From your computer', title: 'Attach files from your computer', icon: 'cloud-upload' });
    if (files) out.push({ id: 'files', name: 'Mention file', hint: 'From this project', title: 'Add files or folders to your message', icon: 'mention' });
    if (files && browser) out.push({ id: 'browser', name: 'Browse the web', hint: 'With Claude in Chrome', title: 'Let Claude use your browser for this message', icon: 'globe' });
    if (sketch && typeof sketch === 'object') out.push(sketch);
    return out;
  }

  /* What Esc does: close the open box, else close the list, else close the list of your messages, else stop a
     running turn. Null when there is nothing to do. */
  /* `stops` false (agentTower.chat.escapeStops off): Esc only closes, as Claude Code's panel with
     claudeCode.escapeStopsClaude off; the Stop button stops the turn. Either way, as on that panel, Esc declines a
     permission request waiting for an answer (`request`) and cancels a question waiting above the message box (`ask`);
     while the turn runs and Esc stops it, stopping it answers them the same way. */
  function escapeAction({ box = false, menu = false, outline = false, status = 'idle', stops = true, request = false, ask = false } = {}) {
    if (box) return 'closeBox';
    if (menu) return 'closeMenu';
    if (outline) return 'closeOutline';
    const running = !!status && status !== 'idle';
    if ((request || ask) && !(stops !== false && running)) return request ? 'deny' : 'cancelAsk';
    return stops !== false && running ? 'abort' : null;
  }

  /* An Esc in the message box, for the Claude Code panel's Esc pressed twice that opens the list of /rewind: `last` is
     when the Esc before it came (0 for none), `now` this one's time; `closes` says it closes a list or a box, which
     starts the count again, and `counts` that it may count (an empty box, an idle conversation, nothing asked). The
     second Esc within `ms` opens the list; { open, last } is what to do and the time to keep. */
  function escTwice({ last = 0, now = 0, closes = false, counts = false, ms = 800 } = {}) {
    if (closes) return { open: false, last: 0 };
    if (!counts) return { open: false, last };
    if (last && now - last <= ms) return { open: true, last: 0 };
    return { open: false, last: now };
  }

  /* The ℹ and ♪ buttons under the message box, on every page; the chime button names Claude Code "Claude". */
  const INFO_TITLE = 'About this conversation: its session id, process id, the directory it started in, where its transcripts are kept, '
    + 'their size, and the token mode';
  function chimeTitle(on, agent) {
    const who = agent === 'Claude Code' ? 'Claude' : String(agent || 'the agent');
    return on ? `A chime when a turn finishes, and when ${who} is waiting for you - click to mute`
      : 'Chimes are muted - click to hear a chime when a turn finishes';
  }
  /* How long a value of the information box says "copied" in its place once a click has copied it. */
  const INFO_COPIED_MS = 900;
  /* The text Copy all, at the bottom of the information box, puts on the clipboard: each of its `rows`
     ({ label, value }) as "<label>: <value>", one a line, as OpenCode Agent Plus copies them. */
  const infoCopyAll = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.label === 'string')
    .map((r) => `${r.label}: ${r.value == null ? '' : r.value}`).join('\n');
  /* Where the information box goes: its bottom 6px above the ℹ button, its left edge
     at the button's but at least 8px inside the page on either side. `button` and `dock` are client rects, `width` the
     box's and `view` the page's width; the place is the dock's { bottom, left } in pixels. */
  function infoPlace(button, dock, width, view) {
    const left = Math.max(8, Math.min(button.left, view - width - 8));
    return { bottom: Math.round(dock.bottom - button.top + 6), left: Math.round(left - dock.left) };
  }

  /* The chime for a change from head `was` to `now` ({ status, pending, waitingFor }): 'permission' or 'question' for a
     new request, 'done' for a turn going idle. Null otherwise, and for the first head after a reset. */
  /* A turn started only by another conversation's message or a scheduled prompt ends without a chime (`byMessage`), as
     Agent Tower sends no notice for its reply, and so does one that answered with quiet replies only (`quietEnd`); a
     request in either still chimes, since it waits for the user. */
  /* A Codex conversation's (`agent` 'Codex') chimes for the requests that are new since `was` (`waits`, view-model
     head().waits): the question's when all of them are questions, the permission's otherwise, and
     ends a turn that only a notice began (`byNotice`) with the chime too. */
  function chimeKind(was, now, agent = '') {
    if (!was || !now) return null;
    if (agent === 'Codex' && Array.isArray(now.waits) && Array.isArray(was.waits)) {
      const before = new Set(was.waits.map((w) => w.id));
      const fresh = now.waits.filter((w) => !before.has(w.id));
      if (fresh.length) return fresh.every((w) => w.chime === 'question') ? 'question' : 'permission';
    } else if ((now.pending || 0) > (was.pending || 0)) return now.waitingFor === 'question' ? 'question' : 'permission';
    const quietStart = now.byMessage === true && !(agent === 'Codex' && now.byNotice === true);
    return was.status !== 'idle' && now.status === 'idle' && !quietStart && now.quietEnd !== true ? 'done' : null;
  }

  /* OpenCode's effort while none is set, the model's own, which OpenCode lists among the values of its effort option
     (after the levels in OpenCode 2). */
  const OPENCODE_DEFAULT = 'default';
  /* The value among `values` of the effort option of a conversation of `agent` that is the effort while none is set and
     no level of it, other than '': OpenCode's 'default'; '' for none. */
  const unsetEffort = (agent, values) => (agent === OPENCODE && Array.isArray(values) && values.some((v) => v && v.value === OPENCODE_DEFAULT) ? OPENCODE_DEFAULT : '');

  /* The effort after the current one of `e` ({ values, value, unset } of the 'effort' option), round to the lowest; the
     program's own level ('') counts as the level its name gives in brackets, such as Default (Medium). Where `e` names
     a value `unset` that is no level (unsetEffort), that value comes after the last level and the first after it, as
     OpenCode's own variant cycle goes. '' when there is no other level. */
  function nextEffort(e) {
    const unset = e && typeof e.unset === 'string' ? e.unset : '';
    const levels = (e && Array.isArray(e.values) ? e.values : []).filter((v) => v && v.value && v.value !== unset);
    if (!levels.length) return '';
    let at = levels.findIndex((v) => v.value === e.value);
    if (at < 0) {
      const own = (e.values.find((v) => v && v.value === '') || {}).name || '';
      const m = /\(([^)]+)\)/.exec(own);
      at = m ? levels.findIndex((v) => v.value === m[1].toLowerCase()) : -1;
    }
    if (unset && at === levels.length - 1) return unset;
    const next = levels[(at + 1) % levels.length].value;
    return next === e.value ? '' : next;
  }

  /* The ring is outlined once 15% of the window or less is left. */
  const ringLow = (pct) => typeof pct === 'number' && pct >= 0 && 100 - pct <= 15;

  /* How an image in a reply is shown: 'data' as it is, 'local' read by the extension, else 'link' (a web address is
     never fetched; a relative path names no folder). */
  function imageKind(src, localOk) {
    const s = String(src || '');
    if (/^data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]/i.test(s)) return 'data';
    if (localOk && /^(?:file:\/\/|\/|[A-Za-z]:[\\/])/.test(s)) return 'local';
    return 'link';
  }

  /* Markdown drops a backslash before punctuation, so the link C:\a\_temp\x.png would become C:\a_temp\x.png: a drive
     path in a link or an image gets forward slashes, which Windows reads the same. Code blocks and code spans stay. */
  const DRIVE_LINK = /(\]\(<?)([A-Za-z]:\\[^)\s>]*)/g;
  function driveSlashes(text) {
    let fence = false;
    return String(text || '').split('\n').map((line) => {
      if (/^\s*(?:```|~~~)/.test(line)) { fence = !fence; return line; }
      if (fence) return line;
      return line.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : part.replace(DRIVE_LINK, (m, open, p) => open + p.replace(/\\/g, '/')))).join('');
    }).join('\n');
  }

  /* A Codex goal's status in words: on the background pill, and on the second line of its card. */
  /* A goal Codex marks blocked is stalled, as the goal bar and Codex's own panel name it (goal-bar.js LABELS). */
  const GOAL_SHORT = Object.freeze({ active: 'goal', paused: 'goal paused', blocked: 'goal stalled', usageLimited: 'goal: usage limit',
    budgetLimited: 'goal: budget spent', complete: 'goal done' });
  const GOAL_STATE = Object.freeze({ active: 'in progress', paused: 'paused', blocked: 'stalled', usageLimited: 'stopped at the usage limit',
    budgetLimited: 'budget spent', complete: 'done' });

  /* An entry of the map that still runs: an ended subagent or claude --bg session does not, nor a Codex subagent whose
     dot is stopped. */
  const runsNow = (e) => !!e && e.ended !== true && e.dot !== 'stopped';
  const listOf = (map, k) => (Array.isArray(map[k]) ? map[k].filter((x) => x && typeof x === 'object') : []);

  /*
   * The words on the background pill for an agent map. In this order, the running work before
   * what is scheduled and the goal: "2 subagents · 1 detached · 1 command · 1 opencode run · 1 codex exec · 1 scheduled ·
   * goal". What is scheduled is counted under that one word: the wake-ups, or a Claude Code conversation's scheduled
   * prompts, with Agent Tower's scheduled tasks that send to the conversation (`schedules`).
   * `agent` is the page's agent. On every page the subagents counted are those still running (runsNow), as the agent
   * map folds the others into its card of ended work: a Codex sub-agent whose dot is stopped has finished, and counts
   * no more than an OpenCode subagent that ended. A Claude Code conversation's work is counted with the
   * subagents that run first: "1 agent · 2 detached · 1 scheduled · 3 tasks · 1 claude -p · 1 claude --bg (1 waiting)". Its
   * ended claude --bg sessions are named only when nothing else is: "2 claude --bg done". With nothing running and only subagents that
   * ended, finished or stopped, the pill says "Agents", as Claude Code's own does, and on the other pages their own word
   * for them without a count: "Agents" on a Codex page, "Subagents" on the others. `inTurn` is how many commands the
   * running turn runs now (inTurnOf): they count with the map's background commands, the terminals of a Codex
   * conversation being every command it still runs, in its turn or after it.
   */
  function mapSummary(map, agent = '', inTurn = 0, failures = 0) {
    if (!map || map.shown !== true) return '';
    const n = (k) => listOf(map, k).length;
    const part = (count, one, many) => (count ? `${count} ${count === 1 ? one : many}` : '');
    const goal = map.goal && typeof map.goal === 'object' ? GOAL_SHORT[map.goal.status] || 'goal' : '';
    const commands = n('background') + (inTurn > 0 ? Math.floor(inTurn) : 0);
    if (agent === 'Claude Code') {
      if (failures > 0) return `${failures} ${failures === 1 ? 'agent' : 'agents'} failed`;
      const subs = listOf(map, 'subagents'), sessions = listOf(map, 'sessions');
      const live = sessions.filter(runsNow), waiting = live.filter((x) => x.state === 'blocked' || x.needs).length;
      /* The claude -p workers and claude --bg sessions are named by their commands, as the agent map's sections and a
         Codex conversation's pill name them. */
      const parts = [part(subs.filter(runsNow).length, 'agent', 'agents'), part(n('detached'), 'detached', 'detached'), part(n('scheduled') + n('schedules'), 'scheduled', 'scheduled'),
        part(commands, 'task', 'tasks'), part(n('workers'), 'claude -p', 'claude -p'), live.length ? `${live.length} claude --bg${waiting ? ` (${waiting} waiting)` : ''}` : ''].filter(Boolean);
      if (parts.length) return parts.join(' · ');
      return sessions.length ? part(sessions.length, 'claude --bg done', 'claude --bg done') : subs.length ? 'Agents' : '';
    }
    /* A Codex conversation's claude -p workers and claude --bg sessions come after its codex exec runs. */
    const subs = listOf(map, 'subagents'), running = subs.filter(runsNow).length;
    const words = [agent === 'Codex' ? part(running, 'agent', 'agents') : part(running, 'subagent', 'subagents'), part(n('detached'), 'detached', 'detached'),
      agent === 'Codex' ? part(commands, 'terminal', 'terminals') : part(commands, 'command', 'commands'), part(n('runs'), 'opencode run', 'opencode runs'), part(n('codexExec'), 'codex exec', 'codex exec'),
      part(n('claudeWorkers'), 'claude -p', 'claude -p'), part(n('claudeBg'), 'claude --bg', 'claude --bg'),
      part(n('wakeups') + n('schedules'), 'scheduled', 'scheduled'), goal].filter(Boolean).join(' · ');
    return words || (subs.length ? (agent === 'Codex' ? 'Agents' : 'Subagents') : '');
  }

  /* How many commands the running turn runs now, from the page's head (head().runningInTurn): 0 when it gives none. */
  const inTurnOf = (head) => {
    const n = Number(head && head.runningInTurn);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };
  /* The map the pill is drawn from: the host's, or, while the turn runs commands (`inTurn`) and the host has none
     because nothing else runs or is set, one with only the conversation's own row, named and dotted from the page's
     `head` (its title, red while it waits for the user), so that the pill shows them. The map lists no row for them.
     The host's own row is red too while the head says the conversation waits: the host may say no more than that work
     runs, as after a turn's end while a subagent's request waits. */
  function pillMap(map, inTurn = 0, head = null) {
    const h = head && typeof head === 'object' ? head : {};
    if (map && map.shown === true && h.status === 'waiting' && !(map.me && map.me.dot === 'waiting')) return { ...map, me: { ...(map.me || {}), dot: 'waiting' } };
    if ((map && map.shown === true) || !(inTurn > 0)) return map;
    return { type: 'agentMap', shown: true, me: { title: typeof h.title === 'string' ? h.title : '', dot: h.status === 'waiting' ? 'waiting' : 'working' },
      background: [], detached: [], runs: [], subagents: [] };
  }

  /* The map /workflows and /tasks open while the conversation has nothing in the background, as Claude Code's panel
     opens its agent map then: this conversation's card alone, its dot as the conversation is (the page's `head`):
     waiting for you, running, or idle. */
  function soloMap(head = null) {
    const h = head && typeof head === 'object' ? head : {};
    const dot = h.status === 'waiting' ? 'waiting' : h.status && h.status !== 'idle' ? 'working' : 'stopped';
    return { type: 'agentMap', shown: true, me: { title: typeof h.title === 'string' ? h.title : '', dot }, background: [], detached: [], runs: [], subagents: [] };
  }

  /* The pill's dot for an agent map: 'waiting' (red) while the conversation waits for the user, 'working' (green) while
     any work it started runs, the commands its turn runs (`inTurn`) too, 'timer' (orange) while all that is left is a
     wake-up, a scheduled prompt or an Agent Tower scheduled task that will be sent, and 'idle' (grey) for a paused
     wake-up, a goal or ended work alone. */
  /* How many of a Claude Code conversation's subagents failed since `since` (the user's last message), as the Claude
     Code panel's new look counts the failures its pill tells of: none while a subagent still runs. */
  function mapFailures(map, since = 0) {
    if (!map || map.shown !== true) return 0;
    const subs = listOf(map, 'subagents');
    if (subs.some(runsNow)) return 0;
    return subs.filter((x) => x.ended === true && x.status === 'failed' && (Number(x.endMs) || 0) > (Number(since) || 0)).length;
  }

  /* `failures` (mapFailures, a Claude Code conversation's) makes the dot red, as on the Claude Code panel. */
  /* A Codex conversation's (`agent` 'Codex') is red while one of its sub-agents' cards waits, not
     while the conversation itself does. */
  function mapDot(map, inTurn = 0, failures = 0, agent = '') {
    if (!map || map.shown !== true) return '';
    if (failures > 0) return 'failed';
    if (agent === 'Codex' ? listOf(map, 'subagents').some((x) => x.dot === 'waiting') : map.me && map.me.dot === 'waiting') return 'waiting';
    if (inTurn > 0 || ['subagents', 'detached', 'background', 'runs', 'codexExec', 'claudeWorkers', 'claudeBg', 'workers', 'sessions'].some((k) => listOf(map, k).some(runsNow))) return 'working';
    if (listOf(map, 'wakeups').some((w) => w.paused !== true) || listOf(map, 'scheduled').some((x) => x.armed === true)
      || listOf(map, 'schedules').some((x) => x.dot === 'timer')) return 'timer';
    return 'idle';
  }

  /* Whether the conversation holds work that a rewind in place would leave behind, as the Claude Code panel's new look
     asks before it rewinds a conversation in place: its turn runs or waits for the user (the page's `head`), or the
     work the background pill counts in its agent map still runs. Such a conversation goes on in a fork of itself
     instead (the host), and its message menu has no Rewind session to here (the page). */
  function holdsWork(map, head = null) {
    const h = head && typeof head === 'object' ? head : {};
    if ((h.status && h.status !== 'idle') || inTurnOf(h) > 0) return true;
    if (!map || map.shown !== true) return false;
    return ['subagents', 'detached', 'background', 'runs', 'codexExec', 'workers', 'sessions'].some((k) => listOf(map, k).some(runsNow));
  }

  /* The first line of `text` that has words, trimmed. */
  const firstLine = (text) => String(text || '').split('\n').map((l) => l.trim()).find(Boolean) || '';

  /* The parts of the second line of a goal's card: its state, then "12,345 of 50,000 tokens" or "12,345 tokens, no
     budget". */
  function goalMeta(goal) {
    const g = goal && typeof goal === 'object' ? goal : {};
    const n = (x) => Number(x || 0).toLocaleString('en-US');
    return [GOAL_STATE[g.status] || String(g.status || 'goal'), g.tokenBudget > 0 ? `${n(g.tokensUsed)} of ${n(g.tokenBudget)} tokens` : `${n(g.tokensUsed)} tokens, no budget`];
  }

  /* The parts of the second line of a wake-up's card, with times written by `stamp(ms)`: "every 10 min", "next 14:05"
     or that it is paused, "until 12/20 14:05". */
  function wakeupMeta(w, stamp = (ms) => String(ms)) {
    const x = w && typeof w === 'object' ? w : {};
    const at = (ms) => (ms > 0 ? stamp(ms) : '');
    return [`every ${Number(x.everyMinutes) || 0} min`, x.paused === true ? 'paused until a turn starts' : at(x.nextMs) && `next ${at(x.nextMs)}`,
      at(x.expiresMs) && `until ${at(x.expiresMs)}`].filter(Boolean);
  }

  /*
   * A reading of a scheduled prompt's cron expression: "every 5 min", "hourly at :07",
   * "daily at 9:30". An expression it cannot read is shown as written: a wrong reading would be worse than none. A list
   * of minutes is a gap only when every gap matches, the wrap into the next hour included.
   */
  function cronText(cron) {
    const c = String(cron || '').trim();
    const two = (n) => String(n).padStart(2, '0');
    let m;
    if ((m = /^\*\/(\d+) \* \* \* \*$/.exec(c))) return `every ${m[1]} min`;
    if ((m = /^(\d+) \* \* \* \*$/.exec(c))) return `hourly at :${two(m[1])}`;
    if ((m = /^(\d+) (\d+) \* \* \*$/.exec(c))) return `daily at ${m[2]}:${two(m[1])}`;
    if ((m = /^(\d+(?:,\d+)+) \* \* \* \*$/.exec(c))) {
      const listed = m[1].split(',').map(Number);
      const mins = [...new Set(listed)].sort((a, b) => a - b);
      if (mins.length === listed.length && mins.every((x) => x >= 0 && x <= 59)) {
        const gap = 60 - mins[mins.length - 1] + mins[0];
        if (mins.every((x, i) => !i || x - mins[i - 1] === gap)) return `every ${gap} min`;
        return `hourly at ${mins.map((x) => `:${two(x)}`).join(', ')}`;
      }
    }
    return c;
  }

  /* When a prompt scheduled to fire once (recurring false) fires: its next time `nextMs` written by `stamp(ms)`, where
     both are known, else the month, day, hour and minute its cron expression pins, as MM/DD HH:MM; '' when neither
     says. */
  function onceAt(t, stamp) {
    const at = t.nextMs > 0 && typeof stamp === 'function' ? stamp(t.nextMs) : '';
    if (at) return at;
    const m = /^(\d{1,2}) (\d{1,2}) (\d{1,2}) (\d{1,2}) \*$/.exec(String(t.cron || '').trim());
    const two = (n) => String(Number(n)).padStart(2, '0');
    return m ? `${two(m[4])}/${two(m[3])} ${two(m[2])}:${two(m[1])}` : '';
  }

  /* The parts of the second line of a scheduled prompt's card: its schedule, then when it last fired, with `ago(ms)`
     writing how long ago ("5m"); and, for one that will not be delivered now (armed false), that it will not be, as the
     Agent map view's card says, or, for one of its session only, which the conversation's next process takes up, that
     it waits for a turn, as a wake-up does (wakeupMeta). The schedule of one that fires once is when it fires ("once at
     01/01 11:06", with `stamp(ms)` writing its next time), as the Claude Code panel's row for the call that scheduled it
     says, rather than the cron expression that pins that time. */
  function scheduledMeta(x, ago = (ms) => String(ms), stamp = null) {
    const t = x && typeof x === 'object' ? x : {};
    const fired = t.firedMs > 0 ? ago(t.firedMs) : '';
    const off = t.armed === false ? (t.durable ? 'will not be delivered' : 'paused until a turn starts') : '';
    const once = t.recurring === false ? onceAt(t, stamp) : '';
    return [once ? `once at ${once}` : cronText(t.cron) || 'one-shot', !fired ? 'never fired' : fired === 'now' ? 'fired just now' : `last fired ${fired} ago`, off].filter(Boolean);
  }

  /* A claude --bg session's state in words, and its dot: green while it runs, orange while it waits
     for an answer, grey once done, red once stopped, failed or dead. */
  const SESSION_WORDS = Object.freeze({ working: 'running', blocked: 'waiting for you', done: 'done', stopped: 'stopped', failed: 'failed', died: 'died' });
  function sessionDot(x) {
    const t = x && typeof x === 'object' ? x : {};
    if (t.ended === true) return t.state === 'done' ? 'idle' : 'failed';
    return t.state === 'blocked' || t.needs ? 'timer' : 'working';
  }

  /* The parts of the second line of a claude --bg session's card: its state, for how long it has run or how long ago it
     ended (with `ago(ms)`), its tokens while it runs and its cost once ended and known (nothing while the engine still
     waits for it), and its id. */
  function sessionMeta(x, ago = (ms) => String(ms)) {
    const t = x && typeof x === 'object' ? x : {};
    const state = !t.ended && t.needs ? SESSION_WORDS.blocked : SESSION_WORDS[t.state] || String(t.state || '');
    const since = (ms, word, fresh) => { if (!(ms > 0)) return ''; const a = ago(ms); return a === 'now' ? fresh : word(a); };
    const when = t.ended ? since(t.endMs, (a) => `${a} ago`, 'just now') : since(t.startMs, (a) => `for ${a}`, 'just started');
    const tokens = !t.ended && t.tokens > 0 ? `${t.tokens < 1000 ? t.tokens : `${Math.round(t.tokens / 1000)}k`} tokens` : '';
    const cost = t.ended && typeof t.costUsd === 'number' ? `$${t.costUsd.toFixed(2)}` : '';
    return [state, when, tokens, cost, String(t.id || '')].filter(Boolean);
  }

  /* How long work ran, as a span of time: 26s, 2m05s, 1h02m; '' for none. */
  function spanText(ms) {
    if (!(typeof ms === 'number' && isFinite(ms) && ms >= 0)) return '';
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m${String(s % 60).padStart(2, '0')}s`;
    return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`;
  }
  /* The second line of a background subagent's card once it ended, as the Claude Code panel writes it: how it ended, how
     long it ran (from `startMs` to `endMs`) and its tokens when the engine counted them. */
  const SUB_END_WORDS = Object.freeze({ done: 'Finished', failed: 'Failed', stopped: 'Stopped' });
  const tokenText = (x) => {
    const n = x && typeof x.tokens === 'number' && x.tokens > 0 ? x.tokens : 0;
    return n ? `${n < 1000 ? n : `${(n / 1000).toFixed(1)}k`} tokens` : '';
  };
  function endedSubagentMeta(x) {
    const t = x && typeof x === 'object' ? x : {};
    const ran = t.startMs > 0 && t.endMs >= t.startMs ? spanText(t.endMs - t.startMs) : '';
    return [SUB_END_WORDS[t.status] || 'Finished', ran, tokenText(t)].filter(Boolean);
  }
  /* The second line of a running subagent's card, as the Claude Code panel writes it: Needs input while it waits on a
     request (`waiting`), else its latest step (`step`, or Working before it has one), how long it has run by `now`, and
     its tokens when the engine counted them. */
  function runningSubagentMeta(x, step, now, waiting = false) {
    const t = x && typeof x === 'object' ? x : {};
    return [waiting ? 'Needs input' : String(step || '') || 'Working', t.startMs > 0 && now >= t.startMs ? spanText(now - t.startMs) : '', tokenText(t)].filter(Boolean);
  }
  /* What a Claude Code conversation's map pill says on hover, as the Claude Code panel says it, or '' when only work
     the page's map adds runs (the detached commands, workers and sessions, the scheduled prompts): an
     agent waits for a permission while a subagent works and the conversation waits for the user; agents work while a
     subagent does; otherwise while background tasks run, how many. */
  function claudePillTip(map, failures = 0) {
    if (!map || map.shown !== true) return '';
    const click = 'Click to open the agent map';
    if (failures > 0) return `An agent failed · ${click}`;
    /* A subagent that handed back and waits on a command of its own (`parked`) is not at work. */
    const working = listOf(map, 'subagents').filter((x) => runsNow(x) && x.parked !== true).length;
    if (working) return `${map.me && map.me.dot === 'waiting' ? 'An agent is waiting for your permission' : 'Agents are working'} · ${click}`;
    const tasks = listOf(map, 'background').filter(runsNow).length;
    return tasks ? `${tasks === 1 ? 'A background task is' : 'Background tasks are'} running · ${click}` : '';
  }

  /* How long a detached command or a claude -p session has run, as its card words it. */
  function runSpan(ms) {
    if (!(ms > 0)) return '';
    const m = Math.round(ms / 60000);
    if (m < 1) return 'under a minute';
    if (m < 90) return `${m} min`;
    const h = Math.round(m / 60);
    return h < 36 ? `${h}h` : `${Math.round(h / 24)}d`;
  }
  /* A background subagent's line on the call that started it, as the Claude Code panel writes it: waiting for an answer
     to one of its requests, or working, with what it is on; '' for a subagent whose line keeps its own words. */
  function backgroundAgentLine(child, waiting) {
    if (!child || typeof child !== 'object') return '';
    if (waiting) return 'Waiting for your permission: see the request below';
    if (child.status !== 'running') return '';
    const on = [...String(child.last || '').trim()];
    return on.length ? `Working in the background: ${on.length > 120 ? `${on.slice(0, 119).join('')}…` : on.join('')}` : 'Working in the background';
  }

  /* A Codex subagent's second line: "active now", or "active 5m ago" with `ago(ms)`. */
  function activeText(ms, ago = (x) => String(x)) {
    if (!(ms > 0)) return '';
    const a = ago(ms);
    return a === 'now' ? 'active now' : `active ${a} ago`;
  }

  /* `/usr/bin/sleep 287` becomes `sleep 287`. */
  const commandTitle = (cmd) => String(cmd || '').replace(/^[/~]\S*\/([^/\s]+)(?=\s|$)/, '$1');

  const COMPACTION_WORDS = { running: 'Compacting…', completed: 'Compacted', failed: 'Compacting failed', cancelled: 'Compacting cancelled' };
  /* A row of the outline holds this many characters and then "…". */
  const OUTLINE_CHARS = 44;
  const cutRow = (s) => (s.length > OUTLINE_CHARS ? `${s.slice(0, OUTLINE_CHARS)}…` : s);
  /* The words of the rail's buttons on Codex's page, by the buttons' ids (chat.js). */
  const CODEX_RAIL_WORDS = Object.freeze({ railTop: 'Top of the conversation', railPrev: 'Previous message',
    navBtn: 'Your messages in this conversation - click one to jump to it', railNext: 'Next message', railBottom: 'Bottom of the conversation' });
  /* How much of a message the hover of its row in the rail's list shows on Codex's page. */
  const RAIL_TIP_CHARS = 220;
  /* That hover's lines, [class, text] each: the message's time, then its first RAIL_TIP_CHARS characters, cut there
     with no ellipsis after them. */
  function railRowTip(time, text) {
    return [['cx-tip-sub', String(time || '')], ['cx-tip-main', String(text || '').slice(0, RAIL_TIP_CHARS)]];
  }

  /* The outline beside the log: the user's messages, numbered, the points where the conversation was compacted, and the
     replies bookmarked (ids in `bookmarks`, a Set or an array, which a page gives when it has no Bookmarks panel), in
     the order of `items` ({ id, kind, text, at, status, hidden }). A bookmark's label is the first line of its reply
     that has words, a link in it by its words as the Bookmarks panel's rows have it (media/bookmarks-panel.js).
     With `opts.rules` (a Codex conversation, as the official Codex panel lists it) a compaction is a 'rule' row only once it
     completed: "Context compacted" and its time (`opts.clock(at)`), with `target` the id of the user's first message
     after it, or '' when there is none yet. With `opts.own` (every page asks for it) a message is a row only when the user
     typed it: not one a supervisor passed on (`supervisor`), one with a `sender` (another conversation's, a subagent's,
     a `claude --bg` session's, a hand-off), a scheduled prompt (`wakeup`) or one marked `synthetic`. */
  const MARK_LINKS = /(`[^`]*`)|!?\[((?:[^[\]]|\[[^[\]]*\])*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+(?:"[^"]*"|'[^']*'))?\)|<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^<>\s]*|[^<>\s@]+@[^<>\s@]+)>/g;
  const markLinks = (line) => line.replace(MARK_LINKS, (all, code, words, address) => (code !== undefined ? code : words !== undefined ? words : address));
  function outlineRows(items, bookmarks, opts = {}) {
    const marks = bookmarks instanceof Set ? bookmarks : new Set(Array.isArray(bookmarks) ? bookmarks : []);
    const rules = !!(opts && opts.rules);
    const own = !!(opts && opts.own);
    const clock = opts && typeof opts.clock === 'function' ? opts.clock : null;
    const out = [];
    let open = [];
    let n = 0;
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || it.hidden === true) continue;
      if (it.kind === 'user') {
        if (own && (it.supervisor || it.sender || it.wakeup || it.synthetic)) continue;
        n += 1;
        for (const r of open) r.target = it.id;
        open = [];
        const words = String(it.text || '').replace(/\s+/g, ' ').trim();
        /* The page draws a compass before a supervisor's message in the outline, and the sender's title before a
           message another conversation sent. */
        out.push({ id: it.id, kind: 'user', n, at: it.at || 0, ...(it.supervisor ? { supervisor: true } : {}),
          ...(it.sender ? { sender: String(it.sender.title || it.sender.sessionId || '') } : {}),
          label: words ? cutRow(words) : '(no text)' });
      } else if (it.kind === 'compaction' && rules) {
        if (it.status !== 'completed') continue;
        const at = it.at || 0;
        const row = { id: it.id, kind: 'rule', at, label: `Context compacted${at && clock ? ` ${clock(at)}` : ''}`, target: '' };
        out.push(row);
        open.push(row);
      } else if (it.kind === 'compaction') {
        out.push({ id: it.id, kind: 'compaction', at: it.at || 0, label: COMPACTION_WORDS[it.status] || 'Compacted' });
      } else if (it.kind === 'text' && marks.has(it.id)) {
        const line = String(it.text || '').split('\n').map((l) => markLinks(l).replace(/^[#>*\-\s`]+/, '').replace(/\s+/g, ' ').trim()).find(Boolean) || '';
        out.push({ id: it.id, kind: 'bookmark', at: it.at || 0, label: line ? cutRow(line) : '(bookmarked reply)' });
      }
    }
    return out;
  }

  /* What the subagent filter does with an item: 'hide' a subagent's own card, a tool call a subagent made, and a
     request a subagent made once it is answered (an open one needs the user, so it stays); 'fold' the parent's call
     that started a subagent, which stays with its progress folded away; '' for the parent's own output. */
  function subagentShare(item) {
    if (!item) return '';
    if (item.kind === 'subagent') return 'hide';
    if (item.subagent && (item.kind === 'tool' || ((item.kind === 'permission' || item.kind === 'question') && item.decision))) return 'hide';
    if (item.kind === 'tool' && item.child) return 'fold';
    return '';
  }

  /* The subagent an item belongs to: its own card, a call or request it made, or the parent's call that started it,
     whose card shows its progress; '' for the conversation's own. */
  function subagentOwner(item) {
    if (!item) return '';
    if (item.kind === 'subagent' && typeof item.childId === 'string') return item.childId;
    if (item.kind === 'tool' && item.child && typeof item.child.childId === 'string') return item.child.childId;
    if (item.subagent && typeof item.subagent.childId === 'string') return item.subagent.childId;
    return '';
  }

  /* The subagents the items name, in the order they first appear, each { childId, title, status } with the latest
     title and status an item gives. A title two of them share gets a number on the later ones. */
  function subagentViews(items) {
    const by = new Map();
    for (const it of Array.isArray(items) ? items : []) {
      const id = subagentOwner(it);
      if (!id) continue;
      /* A message a sub-agent sent (`said` 'message') names one already listed, and lists none of its own. */
      if (it.kind === 'subagent' && it.said === 'message' && !by.has(id)) continue;
      /* The card that shows its progress has its status; a row it made has only its name. */
      const card = it.kind === 'subagent' ? it : it.kind === 'tool' && it.child && it.child.childId === id ? it.child : null;
      const named = card || it.subagent || null;
      const was = by.get(id) || { childId: id, title: '', status: '' };
      by.set(id, { childId: id, title: String((named && named.title) || '') || was.title, status: card && card.status ? String(card.status) : was.status });
    }
    const seen = new Map();
    return [...by.values()].map((v) => {
      const title = v.title || 'Subagent';
      const n = (seen.get(title) || 0) + 1;
      seen.set(title, n);
      return { ...v, title: n > 1 ? `${title} (${n})` : title };
    });
  }

  /* Whether `item` shows under the subagent filter `view`: 'all' shows everything; 'main' leaves out what subagentShare
     hides; a subagent's childId shows only that subagent's rows, and the requests still waiting for the user. */
  function subagentShown(item, view) {
    if (!item || !view || view === 'all') return true;
    if (view === 'main') return subagentShare(item) !== 'hide';
    if ((item.kind === 'permission' || item.kind === 'question') && !item.decision) return true;
    return subagentOwner(item) === view;
  }

  /* The filter as the page's saved state keeps it: `hideSubagents` true is 'main', `subagentView` names one subagent,
     anything else is 'all'. */
  function savedSubagentView(state) {
    const s = state && typeof state === 'object' ? state : {};
    if (s.hideSubagents === true) return 'main';
    const v = s.subagentView;
    return typeof v === 'string' && v && v !== 'main' ? v : 'all';
  }

  /* Whether a subagent in `views` (subagentViews) still runs, which the filter's pill shows with its fill. */
  function subagentsRun(views) {
    return (Array.isArray(views) ? views : []).some((v) => !!v && v.status === 'running');
  }

  /* The words on the filter's pill: what it shows after "Show:", so that the pill alone reads as a choice of whose
     messages show: "Show: All", "Show: Main" or "Show: " and the subagent's title. It leaves the word Agents to the
     background pill beside it, the Claude Code panel's. The same on every agent's page. */
  function subagentViewLabel(view, views) {
    const list = Array.isArray(views) ? views : [];
    if (view === 'main') return 'Show: Main';
    const one = view && view !== 'all' ? list.find((v) => v.childId === view) : null;
    return `Show: ${one ? one.title : 'All'}`;
  }

  /* What the box over the context ring shows, from the page's head `h` (src/ui/view-model.js head()). The counts are the
     head's, or where it has none those of the agent's own account (head.contextDetail):
       remaining      the share of the context left until the agent compacts on its own when it says where, else of
                      the whole window
       model, figures the head line: the model the agent's account names, else the page's, and "41.2k / 400.0k tokens (10%)"
       bar            what fills the window by category, free space left out: { label, width (% of the window), color }
       rows           every category, largest first: { label, tokens, pct (of the window), color (-1 for free space), free };
                      both of the window the agent's account names, when it names one
       memory         the instruction files the agent read, largest first, at most MEMORY_ROWS: { path, full, tokens },
                      `path` with a home folder written ~
       agents         the custom agents the agent describes to the model, largest first, at most MEMORY_ROWS:
                      { name, tokens }
       kinds          the lines by kind of token (head.contextBreakdown), when there is no breakdown by category
     `kfmt` and `pct` format a count and a share, as Agent Tower's kit (media/kit.js) does. */
  const MEMORY_ROWS = 5;
  const homeShort = (p) => String(p || '').replace(/^(\/Users\/[^/]+|\/home\/[^/]+|\/root|[A-Za-z]:[\\/]Users[\\/][^\\/]+)(?=[\\/]|$)/, '~');
  function contextBox(h, { kfmt, pct } = {}) {
    const k = typeof kfmt === 'function' ? kfmt : (n) => String(n);
    const share = typeof pct === 'function' ? pct : () => '';
    const head = h && typeof h === 'object' ? h : {};
    const d = head.contextDetail && typeof head.contextDetail === 'object' ? head.contextDetail : {};
    const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
    const cats = (Array.isArray(d.categories) ? d.categories : []).filter((c) => c && typeof c.label === 'string' && num(c.tokens));
    const used = num(head.contextUsed) || num(d.used);
    /* The window the agent's own account names (Claude Code's answer, which may be less than the model's), as Claude
       Code's panel heads its box, else the model's. */
    const window = num(d.window) || num(head.contextWindow) || cats.reduce((a, c) => a + c.tokens, 0);
    const at = num(d.autoCompactAt);
    const left = (of) => Math.max(0, Math.min(100, Math.round(100 - (used / of) * 100)));
    /* With no window known, only the tokens in use (context-usage.js remainingLine). */
    const remaining = used && at ? `${left(window ? Math.min(at, window) : at)}% of context remaining until auto-compact.`
      : used && window ? `${left(window)}% of context remaining.` : used ? `${k(used)} tokens in context.` : 'Context usage shows after the first reply.';
    const figures = used ? `${k(used)}${window ? ` / ${k(window)}` : ''} tokens${window ? ` (${Math.round((used / window) * 100)}%)` : ''}` : '';
    const colored = cats.filter((c) => c.free !== true);
    /* The categories add up to the window the agent counts them in, which may be less than the model's: Claude Code
       counts them in the window it compacts within. Their shares are of that window. */
    const of = num(d.window) || window;
    const bar = colored.map((c, i) => ({ label: c.label, width: of ? Math.min(100, (c.tokens / of) * 100) : 0, color: i }));
    const rows = cats.slice().sort((a, b) => b.tokens - a.tokens).map((c) => ({ label: c.label, tokens: k(c.tokens), pct: of ? share(c.tokens, of) : '',
      color: c.free === true ? -1 : colored.indexOf(c), free: c.free === true }));
    const files = (Array.isArray(d.memoryFiles) ? d.memoryFiles : []).filter((f) => f && typeof f.path === 'string' && f.path && num(f.tokens));
    const memory = files.slice().sort((a, b) => b.tokens - a.tokens).slice(0, MEMORY_ROWS).map((f) => ({ path: homeShort(f.path), full: f.path, tokens: k(f.tokens) }));
    const agents = (Array.isArray(d.agents) ? d.agents : []).filter((a) => a && typeof a.name === 'string' && a.name && num(a.tokens))
      .sort((a, b) => b.tokens - a.tokens).slice(0, MEMORY_ROWS).map((a) => ({ name: a.name, tokens: k(a.tokens) }));
    /* Parts of the context counted in a category already (the work plan's injections, in Messages): a section each, out
       of the bar and the rows above. */
    const parts = (Array.isArray(d.parts) ? d.parts : []).filter((p) => p && typeof p.label === 'string' && p.label && num(p.tokens))
      .map((p) => ({ label: p.label, since: typeof p.since === 'string' ? p.since : '', line: num(p.count) ? `Injected ${p.count} time${p.count === 1 ? '' : 's'}` : '',
        tokens: k(p.tokens), pct: window ? share(p.tokens, window) : '' }));
    const kinds = !cats.length && typeof head.contextBreakdown === 'string' ? head.contextBreakdown.split('\n').filter(Boolean) : [];
    return {
      remaining, model: typeof d.model === 'string' && d.model ? d.model : head.model ? String(head.model.name || head.model.id || '') : '', figures, bar, rows, parts, memory, agents, kinds,
    };
  }

  /* The text on a queued message's row: the message's text, or for a message without text, what it carries. */
  function queuedText(q) {
    const text = String((q && q.text) || '').trim();
    if (text) return text;
    if (q && Array.isArray(q.attachments) && q.attachments.length) return q.attachments.map((a) => String((a && a.name) || '')).filter(Boolean).join(', ');
    const n = (k, one) => { const c = Math.max(0, Math.floor(Number(q && q[k]) || 0)); return c ? `${c} ${one}${c === 1 ? '' : 's'}` : ''; };
    return [n('images', 'image'), n('documents', 'file'), n('selections', 'selection')].filter(Boolean).join(' and ');
  }

  function prefillText(value, text) {
    const v = String(value || '');
    const t = String(text || '');
    if (!v) return t;
    return /\s$/.test(v) ? v + t : `${v} ${t}`;
  }

  /* Whether the models listed are only OpenCode's own free ones (opencode/…), as before any provider is connected. */
  function onlyFreeModels(list) {
    const l = Array.isArray(list) ? list.filter((m) => m && typeof m.id === 'string') : [];
    return l.length > 0 && l.every((m) => m.id.startsWith('opencode/'));
  }

  /* Bedrock's cross-Region geographies with the names OpenCode's model list uses, in the picker's order. */
  const GEOGRAPHIES = { global: 'Global', us: 'US', eu: 'EU', apac: 'APAC', jp: 'JP', au: 'AU', in: 'India', ca: 'Canada', 'us-gov': 'GovCloud' };
  const GEO_ORDER = Object.keys(GEOGRAPHIES);
  const GEO_SUFFIX = new RegExp(`\\s*\\((?:${Object.values(GEOGRAPHIES).join('|')})\\)\\s*$`);
  /* A Bedrock id is vendor.model, so a geography prefix leaves at least two dots: `us.xai.grok-4.7` is one, while
     `deepseek.v3.2` is not. The id without the prefix calls the model in the Region OpenCode uses. */
  function modelVariant(id) {
    const s = String(id || '');
    const cut = s.lastIndexOf('/') + 1;
    const m = /^(us-gov|us|eu|apac|jp|au|in|ca|global)\.([^.]+\..+)$/.exec(s.slice(cut));
    return m ? { base: s.slice(0, cut) + m[2], geo: m[1], label: GEOGRAPHIES[m[1]] } : { base: s, geo: '', label: 'In-Region' };
  }

  /*
   * The model picker's rows: [{ label, families: [{ key, name, variants: [{ id, name, geo, label }] }] }]. The
   * variants of one model across geographies share a row, named without its geography.
   */
  /* `ordered`: the groups and the models in each keep the order the agent lists them in; otherwise both go by name.
     `apart`: each model gets a separate row under its name, including one for another geography. Claude Code's
     model menu lists its models both ways. */
  function modelFamilies(models, groupOf, { ordered = false, apart = false } = {}) {
    const groups = new Map();
    for (const m of Array.isArray(models) ? models : []) {
      if (!m || typeof m.id !== 'string') continue;
      const label = groupOf(m);
      if (!groups.has(label)) groups.set(label, new Map());
      const v = modelVariant(m.id);
      const key = apart ? m.id : v.base;
      const fams = groups.get(label);
      if (!fams.has(key)) fams.set(key, { key, name: '', variants: [] });
      const name = String(m.name || m.id);
      fams.get(key).variants.push({ id: m.id, name, geo: v.geo, label: v.label, ...(typeof m.description === 'string' && m.description ? { description: m.description } : {}) });
    }
    const rank = (v) => (v.geo ? GEO_ORDER.indexOf(v.geo) : GEO_ORDER.length);
    const byName = (a, b) => (ordered ? 0 : a.name.localeCompare(b.name));
    return [...groups].map(([label, fams]) => ({
      label,
      families: [...fams.values()].map((f) => {
        f.variants.sort((a, b) => rank(a) - rank(b));
        const plain = f.variants.find((v) => !v.geo);
        /* Only a parenthesized geography is dropped: "Sonnet 4.6 (1M context)" is a model of its own. */
        f.name = apart || plain ? (plain || f.variants[0]).name : f.variants[0].name.replace(GEO_SUFFIX, '') || f.variants[0].name;
        return f;
      }).sort(byName),
    })).sort((a, b) => (ordered ? 0 : a.label.localeCompare(b.label)));
  }

  /* The listed model that is the conversation's model `current`: the one of its id, else the one only a context mark
     after the id tells apart (Claude Code names global.anthropic.claude-opus-5-5[1m] the model it lists by that id,
     and runs it as global.anthropic.claude-opus-5-5), when one alone does; '' when the list has none, which the
     menu then shows under In use. */
  function listedCurrent(list, current) {
    const ids = (Array.isArray(list) ? list : []).map((m) => (m && typeof m.id === 'string' ? m.id : '')).filter(Boolean);
    const cur = String(current || '');
    if (!cur) return '';
    if (ids.includes(cur)) return cur;
    const bare = (id) => id.replace(/\[[^\]]*\]$/, '');
    const same = ids.filter((id) => bare(id) === bare(cur));
    return same.length === 1 ? same[0] : '';
  }

  /* The model a Claude Code page's menu checks: Default while it is the conversation's choice (`selection`: no model
     picked and none named in its settings), as the Claude Code panel checks it, also when the list has the model it
     resolves to on a row of its own (on Bedrock, Opus 5.5's); else the listed one the conversation runs (listedCurrent),
     else Default, as the Claude Code panel checks it while no model was picked: the program then runs the model its
     settings name, which its list may not have; '' when the list has no Default. */
  function claudeCurrent(list, current, selection = '') {
    const d = (Array.isArray(list) ? list : []).find((m) => m && typeof m.id === 'string' && /\/default$/.test(m.id));
    if (d && selection === d.id) return d.id;
    const listed = listedCurrent(list, current);
    if (listed) return listed;
    return d ? d.id : '';
  }

  /*
   * The model menu's row over Set as default for new conversations while the settings of the page's agent fix the model
   * or the effort its new conversations start with (chat.js renderNewDefault): { name, desc, title }, or null while
   * neither is fixed. `fixed` is the host's { model, modelId, effort, keys } (chat/src/host/new-settings.js fixedOf),
   * `list` the page's models, where the model is named as its row is, else as the setting holds it, and `efforts` the
   * levels of the conversation's effort, which name the effort, else it is the setting's with a capital. `agent` is
   * the page's agent, for the tooltip.
   */
  function newFixedRow(fixed, { list = [], efforts = [], agent = '' } = {}) {
    if (!fixed || typeof fixed !== 'object') return null;
    const model = typeof fixed.model === 'string' ? fixed.model : '';
    const effort = typeof fixed.effort === 'string' ? fixed.effort : '';
    const keys = Array.isArray(fixed.keys) ? fixed.keys.filter((k) => typeof k === 'string' && k) : [];
    if ((!model && !effort) || !keys.length) return null;
    const id = typeof fixed.modelId === 'string' && fixed.modelId ? fixed.modelId : model;
    const row = model ? (Array.isArray(list) ? list : []).find((m) => m && (m.id === id || m.id === model || (m.invokeId && m.invokeId === model))) : null;
    const modelName = !model ? '' : row && row.name ? (row.description ? modelWords(row.name, row.description).name : row.name) : model;
    const level = effort ? (Array.isArray(efforts) ? efforts : []).find((v) => v && v.value === effort) : null;
    const effortName = !effort ? '' : (level && level.name) || effort.charAt(0).toUpperCase() + effort.slice(1);
    const parts = model && effort ? 'model and effort' : model ? 'model' : 'effort';
    const picked = model && effort ? 'A model or effort' : model ? 'A model' : 'An effort';
    return {
      name: `New conversations: ${[modelName, effortName ? `effort ${effortName}` : ''].filter(Boolean).join(', ')}`,
      desc: 'Set in Settings',
      title: `${keys.join(' and ')} ${keys.length > 1 ? 'set' : 'sets'} the ${parts} new ${agent ? `${agent} ` : ''}conversations start with. ${picked} you pick here is for this conversation alone. Click to open ${keys.length > 1 ? 'these settings' : 'the setting'}.`,
    };
  }

  function filterModelFamilies(groups, query) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return groups;
    const hit = (text) => words.every((w) => text.includes(w));
    return groups.map((g) => ({
      label: g.label,
      families: g.families.map((f) => ({ ...f, variants: f.variants.filter((v) => hit(`${g.label} ${f.name} ${v.name} ${v.id} ${v.label}`.toLowerCase())) }))
        .filter((f) => f.variants.length),
    })).filter((g) => g.families.length);
  }

  /* Where the rows of the / and @ lists mark the words typed (slash-match.js matchIn). */
  const matchIn = (text, typed, apart = false) => matchOf().matchIn(text, typed, apart);

  return { matchIn, addMenu, attachKind, readsAsText, SNIFF_BYTES, MAX_IMAGE_BYTES, IMAGE_READ_MAX, IMAGE_FITS, imageFit, FIT_LEAST_SIDE, fitImage, imageTools, IMAGE_WORDS, shiftHint, shiftHintWords, SHIFT_HINT_MS, SHIFT_HINT_EVERY_MS, attachedWords, attachRefusal, overMessageNote, tooLargeNote, leftOutBanner, noticeHead, documentFits, editorDocument, namesShown, MAX_DOCUMENTS, MAX_DOCUMENT_BYTES, MAX_DOCUMENTS_BYTES, ATTACH_IMAGE_TYPES, TEXT_TYPES, TEXT_EXTENSIONS, TEXT_NAMES, mapFailures, runSpan, backgroundAgentLine, slashToken, slashAround, codexDraft, CODEX_EMPTY_ONLY, filterCommands, slashItems, goalTitle, CODEX_SHARED, CODEX_SECTION, slashEnter, historyStep, nextMode, atToken, insertToken, filesInText, imageOfDataUrl, escapeAction, escTwice, chimeKind, INFO_TITLE, chimeTitle, INFO_COPIED_MS, infoCopyAll, infoPlace, ringLow, imageKind, driveSlashes, mapSummary, inTurnOf, pillMap, nextEffort, unsetEffort, mapDot, firstLine, goalMeta, wakeupMeta, GOAL_SHORT, GOAL_STATE, commandTitle, outlineRows, subagentShare, mentionRanges, onlyFreeModels, modelVariant, modelFamilies, filterModelFamilies, claudeCurrent, queuedText, prefillText, hasToken, insertRefs, appendDraft, putBack, enterAction, permissionModes, contextPill, autoContext, ASK, AUTO, BYPASS, subagentOwner, subagentViews, subagentShown, savedSubagentView, subagentViewLabel, contextBox, cronText, scheduledMeta, sessionDot, sessionMeta, SESSION_WORDS, activeText, COMMANDS_SHOWN, selectAllKey, undoPasteKey, historyKey, pasteMarks, boxEdit, belowThreshold, claudeModes, offModes, modelWords, spanText, endedSubagentMeta, listedCurrent, newFixedRow, runningSubagentMeta, claudePillTip, tokenText, holdsWork, slashLit, CODEX_RAIL_WORDS, RAIL_TIP_CHARS, railRowTip, contextTip, mentionKeys, focusHint, suggestionShows, pasteAttaches, pasteTooLarge, PASTE_NAME, soloMap, modelPillTip, nameParts, attName, widenCards, fitCardRow, commandRange, subagentsRun };
}));
