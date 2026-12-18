// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, the name at the start of the row of a call that the Claude Code panel's new look has no row of
 * its own for, as the panel names it (media/chat.js ownRow):
 *
 *   panelName(name)   the panel's name of tool `name`: its own words for a few tools first ("Update todos", "Plan mode";
 *                     PowerShell as it is, CALLED); a tool Claude Code has in words ("Enter worktree", "Send message"),
 *                     or in other words of the panel's for a few ("Create task", "List resources", "Notify"); a tool
 *                     Claude Code does not have whose name is two words or more run together in those words, unless
 *                     they name a tool it has, and one whose name is a name of the panel's in brackets ("[bash]").
 *   rowName(name)     the name the row of a call of `name` starts with, or '' where the row keeps the tool's own name:
 *                     the panel's name of the tool, but "Claude’s plan" and "Edit notebook cell" for the rows that
 *                     present a plan and edit a cell (ROW_NAMES). The tools the panel draws a row of their own for,
 *                     with a name of its own, are left out (OWN_ROWS), and so are MCP tools (chat.js mcpRow).
 *   toolName(name)    the name a call's row keeps when nothing else names it: the tool's present name for a call of
 *                     the older name it had, as the panel draws a Task call as an Agent call (ALIASES), else `name`.
 *   stepName(name, mcpHead, step)
 *                     the name a call of `name` has in a subagent's steps (claude-agent-steps.js), which the panel
 *                     names as it names the call's row: rowName's, those of the rows left out of it (STEP_NAMES), a
 *                     SendUserFile's by the words of `step` (sendName), an MCP tool's server and then the tool's words
 *                     after a dot, as mcpHead(name) (agent-own.js) gives them, and any other tool's toolName().
 *   sentFiles(input)  the files a SendUserFile call's input sends, as the panel lists them after the row's name:
 *                     [{ path, name, opens }], `name` the file's name, or its whole path for one the panel does not
 *                     open from the row (a network share, `opens` false). sentWords(input) joins their names with
 *                     ", ", the words the view model gives the call's row.
 *   sendName(words)   the name of a SendUserFile call's row, its words sentWords': "Send", or the tool's own name for a
 *                     call that names no file, as the panel names it.
 *   sendRow(item)     the row of a SendUserFile call: { name, summary, files } (sentFiles of its input), or null for
 *                     any other call; paintSent(node, row) writes its files' names after the row's name, a link to
 *                     each file the panel opens from there.
 *   worktreeRow(item) the row of an EnterWorktree or ExitWorktree call, as the panel draws it: { name, summary, fields,
 *                     said, cut }, `summary` the words after the name (the first of the input's fields the panel looks
 *                     in that is one short line, SUMMARY_KEYS and oneLine), `fields` the input's other fields as JSON of
 *                     an object ('' for none), which the row's box lists, and `said` the result the box shows: without
 *                     the sentence the program adds after moving the session into the worktree where the result came
 *                     as one text, which the panel also drops then, `cut` true, the box then opening the whole result
 *                     in an editor as the panel's does; whole where the result came as blocks of text (the engine's
 *                     `resultInBlocks`), as the panel shows it. Null for any other call.
 *   enteredOwn(text)  whether an EnterPlanMode's result is the program's own words for entering plan mode (PLAN_ENTERED:
 *                     they start with its head and end with its tail), whose row's Entered opens nothing, as the panel's
 *                     opens nothing then; any other result its Entered opens in an editor, as the panel's does.
 *
 * The functions read the item alone, so the tests can require this file; the page loads it as window.ClaudeToolNames
 * before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeToolNames = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The tools Claude Code has; the panel names each by splitting its name into words. */
  const TOOLS = Object.freeze(['Agent', 'Artifact', 'AskUserQuestion', 'Bash', 'ClaudeDesign', 'CronCreate', 'CronDelete', 'CronList', 'Edit',
    'EndConversation', 'EnterPlanMode', 'EnterWorktree', 'ExitPlanMode', 'ExitWorktree', 'Glob', 'Grep', 'ListAgents', 'ListMcpResourcesTool', 'LSP',
    'Monitor', 'NotebookEdit', 'OfferChromeSetup', 'PowerShell', 'Projects', 'propose_skills', 'PushNotification', 'Read', 'ReadMcpResourceDirTool',
    'ReadMcpResourceTool', 'ReadNotifications', 'RemoteTrigger', 'ReportFindings', 'ScheduleWakeup', 'SendFeedback', 'SendMessage', 'SendUserFile',
    'SendUserMessage', 'SetGoal', 'ShareOnboardingGuide', 'ShowOnboardingRolePicker', 'Skill', 'SubagentHandback', 'TaskCreate', 'TaskGet', 'TaskList',
    'TaskStop', 'TaskUpdate', 'TodoWrite', 'ToolSearch', 'WaitForMcpServers', 'WebFetch', 'WebSearch', 'Workflow', 'Write']);
  /* The panel's own words for some tools, which name the tool before anything else does: PowerShell keeps its name. The
     host titles a call's parts with the same words (src/host/open-content.js CALLED). */
  const CALLED = Object.freeze({ AskUserQuestion: 'Question', EnterPlanMode: 'Plan mode', ExitPlanMode: 'Plan', PowerShell: 'PowerShell',
    SandboxNetworkAccess: 'Network access', SendToProject: 'Send to project', TodoWrite: 'Update todos', ToolSearch: 'Search tools' });
  /* The tools the panel names in words of its own, in place of their names split into words. */
  const OWN_NAMES = Object.freeze({
    CronCreate: 'Schedule', CronDelete: 'Cancel schedule', CronList: 'List schedules', ListMcpResourcesTool: 'List resources', PushNotification: 'Notify',
    ReadMcpResourceDirTool: 'Read resource folder', ReadMcpResourceTool: 'Read resource', ScheduleWakeup: 'Schedule wakeup', SubagentHandback: 'Send report',
    TaskCreate: 'Create task', TaskGet: 'Read task', TaskList: 'List tasks', TaskStop: 'Stop task', TaskUpdate: 'Update task',
  });
  /* Other names the panel gives its rows. */
  const OTHER_NAMES = Object.freeze([...Object.values(CALLED), 'Chart']);
  /* The rows the panel names otherwise than it names their tool: the call that presents a plan, a notebook cell's edit. */
  const ROW_NAMES = Object.freeze({ ExitPlanMode: 'Claude\u2019s plan', NotebookEdit: 'Edit notebook cell' });
  /* The tools whose row the panel draws with a name of its own, which the row keeps as the page names it; a
     SendUserFile's row is sendRow's. */
  const OWN_ROWS = new Set(['AskUserQuestion', 'ToolSearch', 'SandboxNetworkAccess', 'TaskOutput', 'AgentOutputTool', 'Search', 'SendUserFile']);
  /* What those rows are named in a subagent's steps, where the page draws no row of their own for them. */
  const STEP_NAMES = Object.freeze({ AskUserQuestion: 'Question', ToolSearch: 'Search tools', SandboxNetworkAccess: 'Network access' });
  /* Older names of tools, which the panel draws as the tool of the present name. */
  const ALIASES = Object.freeze({ Task: 'Agent' });
  const own = (map, key) => (Object.prototype.hasOwnProperty.call(map, key) ? map[key] : '');
  /* A name made of two or more capitalised words run together. */
  const RUN_TOGETHER = /^[A-Z][a-z]+(?:[A-Z][a-z]*)+$/;
  /* Row names the panel uses for tools outside TOOLS. */
  const OTHER_ROWS = /^(?:\w+ notebook cell|Claude in .+|Chrome\b.*)$/i;

  const KNOWN = new Set(TOOLS);
  /* A tool's name as words: split at underscores and dashes, or before each capital that starts a word; a word with a
     capital after its first letter stays as it is and the others are lower-cased; then "MCP" and "GitHub" get their
     usual spelling, and the name's first letter is a capital. */
  function words(name) {
    const s = String(name);
    const parts = /[_-]/.test(s) ? s.split(/[_-]+/) : s.split(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z]{2})(?=[A-Z][a-z]{2})/);
    const w = (parts.filter(Boolean).map((t) => (/.[A-Z]/.test(t) ? t : t.toLowerCase())).join(' ') || s)
      .replace(/\bmcp\b/, 'MCP').replace(/\bgit hub\b/, 'GitHub');
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  const TAKEN = new Set([...TOOLS, ...TOOLS.map(words), ...OTHER_NAMES, ...Object.values(OWN_NAMES)].map((n) => n.toLowerCase()));
  const taken = (n) => TAKEN.has(n.toLowerCase()) || OTHER_ROWS.test(n);

  /* The panel's name for tool `name`; rowName() gives '' where that is the tool's own name. */
  function panelName(name) {
    const n = String(name || '');
    if (!n) return '';
    if (own(CALLED, n)) return CALLED[n];
    if (KNOWN.has(n)) return OWN_NAMES[n] || words(n);
    if (taken(n)) return `[${n}]`;
    const w = words(n);
    return RUN_TOGETHER.test(n) && !taken(w) ? w : n;
  }
  function rowName(name) {
    const n = String(name || '');
    if (!n || OWN_ROWS.has(n) || /^mcp__/.test(n)) return '';
    const p = own(ROW_NAMES, n) || panelName(n);
    return p === n ? '' : p;
  }
  const toolName = (name) => own(ALIASES, String(name || '')) || String(name || '');
  function stepName(name, mcpHead, step) {
    const n = String(name || '');
    const head = /^mcp__/.test(n) && typeof mcpHead === 'function' ? mcpHead(n) : null;
    if (head && head.name) return head.tool ? `${head.name} \u00b7 ${head.tool}` : head.name;
    if (n === SEND) return sendName(step && step.summary);
    return rowName(n) || own(STEP_NAMES, n) || toolName(n);
  }

  const SEND = 'SendUserFile';
  /* A path the panel shows whole after the row's name and does not open from it: a network share (\\server\share, but
     not a WSL distribution's \\wsl$\<name>) or a path in Windows' object namespace (\??\). */
  function farPath(p) {
    if (/^[\\/]\?\?[\\/]/.test(p)) return true;
    if (!/^[\\/]{2}/.test(p)) return false;
    const wsl = /^[\\/]{2}wsl(?:\$|\.localhost)[\\/]([^\\/]*)/i.exec(p);
    return !wsl || /^\.{0,2}[. ]*$/.test(wsl[1]);
  }
  function sentFiles(input) {
    const v = plain(input) ? input : inputOf({ input });
    const files = v.files;
    return (Array.isArray(files) ? files : [files]).filter((f) => typeof f === 'string' && f.trim() !== '').slice(0, 50).map((f) => {
      const path = f.trim();
      const opens = !farPath(path);
      return { path, name: opens ? path.split(/[\\/]/).pop() || path : path, opens };
    });
  }
  const sentWords = (input) => sentFiles(input).map((f) => f.name).join(', ');
  const sendName = (words) => (String(words || '') ? 'Send' : SEND);
  function sendRow(item) {
    if (!plain(item) || item.kind !== 'tool' || item.name !== SEND) return null;
    const summary = String(item.summary || '');
    return { name: sendName(summary), summary, files: summary ? sentFiles(item.input) : [] };
  }
  /* Writes the names of row `row`'s files (sendRow) into `node`, the words after the row's name, as the panel writes
     them: a link to each file it opens from the row (a.file-link, which the page opens as it opens a file's row), the
     others as they are, ", " between them. `node` is left as it is while its words are not those names. */
  function paintSent(node, row) {
    const files = row && Array.isArray(row.files) ? row.files : [];
    if (!node || !files.length || !files.some((f) => f.opens)) return false;
    const key = JSON.stringify(files.map((f) => [f.path, f.opens]));
    if (node.dataset.sent === key && node.children.length) return true;
    if (node.textContent !== files.map((f) => f.name).join(', ')) return false;
    const doc = node.ownerDocument;
    const parts = [];
    files.forEach((f, i) => {
      if (i) parts.push(', ');
      if (!f.opens) { parts.push(f.name); return; }
      const a = doc.createElement('a');
      a.className = 'file-link';
      a.textContent = f.name;
      a.dataset.path = f.path;
      parts.push(a);
    });
    node.replaceChildren(...parts);
    node.dataset.sent = key;
    return true;
  }

  /* The input fields the panel checks, in this order, for the words after a tool's name, and how long their value may
     be. */
  const SUMMARY_KEYS = Object.freeze(['subject', 'summary', 'reason', 'description', 'name', 'operation', 'action', 'prompt', 'message']);
  const SUMMARY_MAX = 80;
  /* What the program adds to EnterWorktree's result. */
  const ENTERED_TAIL = ' The session is now working in the worktree. Use ExitWorktree to leave mid-session, or exit the session to be prompted.';
  const WORKTREE_CALLS = new Set(['EnterWorktree', 'ExitWorktree']);
  const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  function inputOf(item) {
    if (plain(item && item.input)) return item.input;
    try { const v = JSON.parse(String((item && item.input) || '')); return plain(v) ? v : {}; } catch (_) { return {}; }
  }
  const oneLine = (v) => typeof v === 'string' && v.trim() !== '' && !v.includes('\n') && v.trim().length <= SUMMARY_MAX;

  function worktreeRow(item) {
    const it = plain(item) ? item : null;
    const name = it ? String(it.name || '') : '';
    if (!it || it.kind !== 'tool' || !WORKTREE_CALLS.has(name)) return null;
    const input = inputOf(it);
    const key = SUMMARY_KEYS.find((k) => oneLine(input[k])) || '';
    const rest = Object.entries(input).filter(([k]) => k !== key);
    const result = typeof it.result === 'string' ? it.result : '';
    const cut = name === 'EnterWorktree' && it.state === 'done' && it.resultInBlocks !== true && result.endsWith(ENTERED_TAIL);
    const said = cut ? result.slice(0, -ENTERED_TAIL.length) : result;
    return { name: words(name), summary: key ? input[key].trim() : '', fields: rest.length ? JSON.stringify(Object.fromEntries(rest)) : '', said, cut };
  }

  /* How the program's words for entering plan mode start and end. */
  const PLAN_ENTERED = Object.freeze({
    head: 'Entered plan mode. You should now focus on exploring the codebase and designing an implementation approach.\n\n',
    tail: 'Remember: DO NOT write or edit any files yet. This is a read-only exploration and planning phase.',
  });
  const enteredOwn = (text) => typeof text === 'string' && text.startsWith(PLAN_ENTERED.head) && text.endsWith(PLAN_ENTERED.tail);

  return { rowName, panelName, toolName, stepName, words, worktreeRow, enteredOwn, PLAN_ENTERED, sentFiles, sentWords, sendName, sendRow, paintSent, TOOLS, CALLED, OWN_NAMES, OWN_ROWS, ALIASES,
    ENTERED_TAIL, SUMMARY_KEYS };
}));
