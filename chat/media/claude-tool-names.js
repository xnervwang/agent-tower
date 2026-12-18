// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, the name at the start of the row of a call that the Claude Code panel's new look has no row of
 * its own for, as the panel names it (media/chat.js ownRow):
 *
 *   rowName(name)     the panel's name of tool `name`, or '' where the row keeps the tool's own name. A tool Claude
 *                     Code has is named in words ("Enter worktree", "Send message"), or in the panel's own words for a
 *                     few ("Create task", "List resources", "Notify"); a tool Claude Code does not have whose name runs
 *                     two or more capitalised words together is named in those words, unless they would name a tool it
 *                     has; a tool whose name is already one of the panel's names is shown in brackets ("[bash]"). For
 *                     tools the panel draws with a row and a name of their own (OWN_ROWS) it gives ''.
 *   worktreeRow(item) the row of an EnterWorktree or ExitWorktree call, as the panel draws it: { name, summary, fields,
 *                     said }, `summary` the words after the name (the first of the input's fields the panel looks in
 *                     that is one short line, SUMMARY_KEYS and oneLine), `fields` the input's other fields as JSON of
 *                     an object ('' for none), which the row's box lists, and `said` the result the box shows, without
 *                     the sentence the program adds after moving the session into the worktree, which the panel also
 *                     drops. Null for any other call.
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
  /* The panel's own names for some tools, used in place of the tool's name split into words. */
  const OWN_NAMES = Object.freeze({
    CronCreate: 'Schedule', CronDelete: 'Cancel schedule', CronList: 'List schedules', ListMcpResourcesTool: 'List resources', PushNotification: 'Notify',
    ReadMcpResourceDirTool: 'Read resource folder', ReadMcpResourceTool: 'Read resource', ScheduleWakeup: 'Schedule wakeup', SubagentHandback: 'Send report',
    TaskCreate: 'Create task', TaskGet: 'Read task', TaskList: 'List tasks', TaskStop: 'Stop task', TaskUpdate: 'Update task',
  });
  /* Other names the panel gives its rows. */
  const OTHER_NAMES = Object.freeze(['Question', 'Plan mode', 'Plan', 'PowerShell', 'Network access', 'Send to project', 'Update todos', 'Search tools', 'Chart']);
  const OWN_ROWS = new Set(['AskUserQuestion', 'ToolSearch', 'SandboxNetworkAccess', 'TaskOutput', 'AgentOutputTool', 'Search']);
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
    if (KNOWN.has(n)) return OWN_NAMES[n] || words(n);
    if (taken(n)) return `[${n}]`;
    const w = words(n);
    return RUN_TOGETHER.test(n) && !taken(w) ? w : n;
  }
  function rowName(name) {
    const n = String(name || '');
    if (!n || OWN_ROWS.has(n) || /^mcp__/.test(n)) return '';
    const p = panelName(n);
    return p === n ? '' : p;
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
    const said = name === 'EnterWorktree' && it.state === 'done' && result.endsWith(ENTERED_TAIL) ? result.slice(0, -ENTERED_TAIL.length) : result;
    return { name: words(name), summary: key ? input[key].trim() : '', fields: rest.length ? JSON.stringify(Object.fromEntries(rest)) : '', said };
  }

  return { rowName, panelName, words, worktreeRow, TOOLS, OWN_NAMES, OWN_ROWS, ENTERED_TAIL, SUMMARY_KEYS };
}));
