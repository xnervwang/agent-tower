// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A tool call's input or output opened in an editor, as the Claude Code panel opens one: a read-only document named
 * after the call, with a few letters that tell two apart, its text as the page has it.
 *
 * The two languages are the panel's own, contributed under the same ids in package.json with the same
 * configurationDefaults, so that either extension alone gives them and both together give one of each (VS Code merges
 * the languages of one id from every extension, and their language defaults):
 *   - WRAPPED_TEXT, "Plain Text (wrapped)": plain text whose lines wrap. A text that would open as plain text opens in it
 *     when it is of one line, or when the part asks for it (partWraps);
 *   - CHANGED_PARTS: the two sides of a diff of the changed parts alone, without line numbers, which would be those of
 *     the pieces rather than of the file.
 *
 * A call's part gets the title the panel's new look gives it (partTitle): "<tool> input", "<tool> output" or
 * "<tool> prompt", the tool by the name the panel gives it on a Claude Code page ("Web fetch", "Update todos",
 * "post_message (Slack)") and by its own name on another agent's page. The panel's old look, which Agent Tower does
 * not draw, titles it "<tool> tool output" and labels every tab with a few letters after the title.
 */
const { isChatTab } = require('./diff-group');

const SCHEME = 'agent-tower-content';
const WRAPPED_TEXT = 'claude-wrapped-text';
const CHANGED_PARTS = 'claude-changed-parts';
/* The documents kept to open again, the latest first out. */
const KEPT = 200;
const MAX = 2000000;

const texts = new Map();
/* The workspaces the documents' provider is registered with: one in a window; one for each stand-in of a test. */
const registered = new WeakSet();

/* Tools are matched by name without case, underscores or dashes, which covers the names of Claude Code, Codex and
   OpenCode. Calls whose output a shell printed: a command's (chat/media/chat.js isShell), or a background command's
   read back. */
const PRINTED = new Set(['bash', 'shell', 'execcommand', 'localshell', 'runterminalcmd', 'terminal', 'command', 'exec', 'taskoutput', 'bashoutput']);
/* Tools whose output is prose or a summary, whatever it looks like: a subagent's report, a skill, a fetched page, a
   search, a plan entered, a wakeup or a scheduled job, a monitor. */
const PROSE_TOOLS = new Set(['agent', 'task', 'skill', 'webfetch', 'websearch', 'enterplanmode', 'schedulewakeup', 'croncreate', 'monitor']);
const toolKey = (name) => String(name || '').toLowerCase().replace(/[_-]/g, '');
/* How much of a text is read to tell prose from code, and the most that is parsed as JSON. */
const SCAN = 20000;
const JSON_MAX = 500000;
/* Of the words on its long lines, the share that are words of a language for a text to read as prose. */
const WORDS_SHARE = 0.75;
const LONG_LINE = 40;

/* Whether `line` is laid out by spaces or drawn: a tab, an arrow or a box-drawing character, a table's rule or its
   cells, an arrow drawn with dashes, a line of carets under code, a shell prompt, words lined up in columns, or an
   indent of two spaces or more that is not a list item's. */
function laidOut(line) {
  if (/[\t\u2191\u2193]/.test(line)) return true;
  for (const ch of line) { const c = ch.codePointAt(0); if (c >= 0x2500 && c <= 0x25ff) return true; }
  if (line.includes('|--') || line.includes('+--') || /-->\s*\S/.test(line)) return true;
  if (line.indexOf('|') !== line.lastIndexOf('|')) return true;
  if (/^ *[\^~|v]+ *$/.test(line) || line.startsWith('$ ')) return true;
  for (const run of line.matchAll(/ {2,}/g)) {
    const before = line[run.index - 1];
    const after = line[run.index + run[0].length];
    if (before === undefined || after === undefined) continue;
    if (run[0].length >= 3 || !/[.:!?]/.test(before)) return true;
  }
  const indent = /^ {2,}(\S.*)$/.exec(line);
  return !!indent && !/^(?:[-*+]|\d+[.)]) /.test(indent[1]);
}

/* Whether `word` is one of a language: a letter first, then letters, marks, digits, apostrophes and hyphens, with the
   quotes, brackets and punctuation that prose puts before and after a word. */
function isWord(word) {
  const core = word.replace(/^[("'\u201c\u2018\u00ab*_`[]+/, '').replace(/[.,;:!?)"\u201d\u00bb*_`\]]+$/, '');
  return /^\p{L}[\p{L}\p{M}\p{N}'\u2019\u3001\u3002\uff0c\uff01\uff1f\uff1a\u300c\u300d\uff08\uff09-]*$/u.test(core);
}

/* Whether `text` reads as prose: none of its lines laid out, and three in four of the words on its lines of 40
   characters or more, after any quote marks, list marker or heading marks, words of a language. */
function readsAsProse(text) {
  const words = [];
  for (const line of String(text || '').slice(0, SCAN).split(/\r?\n/)) {
    if (laidOut(line)) return false;
    const body = line.replace(/^[ >]*(?:(?:[-*+]|#+|\d+[.)]) +)?/, '');
    if (body.length >= LONG_LINE) words.push(...body.split(/\s+/).filter(Boolean));
  }
  return words.length > 0 && words.filter(isWord).length >= words.length * WORDS_SHARE;
}

/* Whether `text` is a JSON object or array. */
function isJsonValue(text) {
  if (typeof text !== 'string' || text.length > JSON_MAX) return false;
  try { const v = JSON.parse(text); return v !== null && typeof v === 'object'; } catch (_) { return false; }
}

/* Whether a call's part opens wrapped, as the Claude Code panel's new look asks: its input always; its output unless
   a shell printed it, when the tool's output is prose (PROSE_TOOLS), or the text reads as prose or is JSON. */
function partWraps({ tool, part, text } = {}) {
  if (part !== 'output') return true;
  const key = toolKey(tool);
  if (PRINTED.has(key)) return false;
  return PROSE_TOOLS.has(key) || readsAsProse(text) || isJsonValue(text);
}

/* The tools Claude Code's panel knows as its own (Claude Code 2.1.352). It shows such a tool's name split into words,
   "NotebookEdit" as "Notebook edit", unless SAID names it, and puts any other tool of such a name in brackets,
   "[bash]". */
const CORE_TOOLS = new Set(['Agent', 'Artifact', 'AskUserQuestion', 'Bash', 'ClaudeDesign', 'CronCreate', 'CronDelete', 'CronList', 'Edit',
  'EndConversation', 'EnterPlanMode', 'EnterWorktree', 'ExitPlanMode', 'ExitWorktree', 'Glob', 'Grep', 'ListAgents', 'ListMcpResourcesTool', 'LSP',
  'Monitor', 'NotebookEdit', 'OfferChromeSetup', 'PowerShell', 'Projects', 'propose_skills', 'PushNotification', 'Read', 'ReadMcpResourceDirTool',
  'ReadMcpResourceTool', 'ReadNotifications', 'RemoteTrigger', 'ReportFindings', 'ScheduleWakeup', 'SendFeedback', 'SendMessage', 'SendUserFile',
  'SendUserMessage', 'SetGoal', 'ShareOnboardingGuide', 'ShowOnboardingRolePicker', 'Skill', 'SubagentHandback', 'TaskCreate', 'TaskGet', 'TaskList',
  'TaskStop', 'TaskUpdate', 'TodoWrite', 'ToolSearch', 'WaitForMcpServers', 'WebFetch', 'WebSearch', 'Workflow', 'Write']);
/* The panel's own words for some tools: CALLED before anything else, SAID in place of a tool's split name. */
const CALLED = new Map([['AskUserQuestion', 'Question'], ['EnterPlanMode', 'Plan mode'], ['ExitPlanMode', 'Plan'], ['PowerShell', 'PowerShell'],
  ['SandboxNetworkAccess', 'Network access'], ['SendToProject', 'Send to project'], ['TodoWrite', 'Update todos'], ['ToolSearch', 'Search tools']]);
const SAID = new Map([['CronCreate', 'Schedule'], ['CronDelete', 'Cancel schedule'], ['CronList', 'List schedules'],
  ['ListMcpResourcesTool', 'List resources'], ['PushNotification', 'Notify'], ['ReadMcpResourceDirTool', 'Read resource folder'],
  ['ReadMcpResourceTool', 'Read resource'], ['ScheduleWakeup', 'Schedule wakeup'], ['SubagentHandback', 'Send report'], ['TaskCreate', 'Create task'],
  ['TaskGet', 'Read task'], ['TaskList', 'List tasks'], ['TaskStop', 'Stop task'], ['TaskUpdate', 'Update task']]);
/* How the panel writes some words of an MCP server's name. */
const SERVER_WORDS = { Github: 'GitHub', Pubmed: 'PubMed', Ai: 'AI', 'Claude-in-chrome': 'Claude in Chrome' };

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/* `name` in words: split at its underscores and dashes, or else where its case changes; each word in lower case
   except one with a capital after its first letter ("LSP"), and the first word capitalised. */
function spoken(name) {
  const parts = name.split(/[_-]/.test(name) ? /[_-]+/ : /(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z]{2})(?=[A-Z][a-z]{2})/).filter(Boolean);
  const words = parts.map((w) => (/.[A-Z]/.test(w) ? w : w.toLowerCase())).join(' ') || name;
  return capital(words.replace(/\bmcp\b/, 'MCP').replace(/\bgit hub\b/, 'GitHub'));
}
/* The lower-case names the panel treats as its own: its tools' names, also split into words, and the words it uses for
   tools. */
const OWN_NAMES = new Set([...CORE_TOOLS, ...[...CORE_TOOLS].map(spoken), ...CALLED.values(), 'Chart', ...SAID.values()].map((n) => n.toLowerCase()));
const ownName = (name) => OWN_NAMES.has(name.toLowerCase()) || /^(?:\w+ notebook cell|Claude in .+|Chrome\b.*)$/i.test(name);

/* The name the Claude Code panel gives tool `name` in the title of a call's part (Claude Code 2.1.352): an MCP server's
   tool as "<tool> (<Server>)", TaskOutput as Task, the panel's own words for a tool (CALLED, SAID), one of its own
   tools in words ("Web fetch"), any other tool whose name is one of the panel's own in brackets, a name in capitalised
   words run together ("FooBar") in words, and any other name as it is. */
function claudeToolName(name) {
  const n = String(name || '');
  if (n === 'TaskOutput') return 'Task';
  if (n.startsWith('mcp__')) {
    const [server = '', ...rest] = n.slice(5).split('__');
    const tool = rest.join('__');
    if (!tool) return n;
    return `${tool} (${server.split('_').map(capital).map((w) => SERVER_WORDS[w] || w).join(' ')})`;
  }
  if (CALLED.has(n)) return CALLED.get(n);
  if (CORE_TOOLS.has(n) || SAID.has(n)) return SAID.get(n) || spoken(n);
  if (ownName(n)) return `[${n}]`;
  return /^[A-Z][a-z]+(?:[A-Z][a-z]*)+$/.test(n) && !ownName(spoken(n)) ? spoken(n) : n;
}

/* The title under which a call of tool `tool` on a page of `engine` opens its `part` ('input', 'output' or 'prompt',
   the last for an Agent call's prompt alone), as the Claude Code panel's new look titles it: "<tool> <part>", any slash
   in the tool's name made an underscore. */
function partTitle(tool, part, engine) {
  const name = String(tool || '') || 'Tool';
  return `${(engine === 'claude' ? claudeToolName(name) : name).replace(/[\\/]/g, '_')} ${part}`;
}

/* Whether `text` opens in WRAPPED_TEXT when it would open as plain text: asked for, or text of one line. */
const wraps = (text, asked) => asked === true || !String(text || '').trimEnd().includes('\n');

/* `doc` in `language`, or `doc` as it is when the editor cannot set it. */
async function inLanguage(vscode, doc, language) {
  const langs = vscode && vscode.languages;
  if (!doc || !langs || typeof langs.setTextDocumentLanguage !== 'function' || doc.languageId === language) return doc;
  try { return (await langs.setTextDocumentLanguage(doc, language)) || doc; } catch (_) { return doc; }
}

/* The name a document titled `title` takes as the Claude Code panel's new look names one: `title` itself, or with
   " (2)", " (3)"... after it while a tab of that label stays open, which is any tab but a preview one the document
   takes the place of: a preview tab in the group in front, or any preview tab while a conversation's tab is in front. */
function freeName(vscode, title) {
  const groups = vscode.window && vscode.window.tabGroups;
  const all = groups && Array.isArray(groups.all) ? groups.all : [];
  const front = groups && groups.activeTabGroup ? groups.activeTabGroup.activeTab : null;
  const chatInFront = !!front && isChatTab(vscode, front);
  const taken = new Set();
  for (const g of all) for (const t of (g && g.tabs) || []) if (!(t.isPreview && (chatInFront || g.isActive))) taken.add(String(t.label || '').trimEnd());
  let name = title;
  for (let n = 2; taken.has(name); n++) name = `${title} (${n})`;
  return name;
}

/* Labels the Claude Code panel's new look puts on a tab instead of its title: Command for a folded command. */
const LABELS = new Map([['command', 'Command'], ['code', 'Code']]);

/* Opens `text` titled `title`, wrapped where `wraps` says; false when there is nothing to open or the editor cannot.
   `subscriptions`, when given, takes the provider of the documents. The document's tab is labelled with the title and
   a few letters that tell two apart; `named`, with the title alone as the Claude Code panel's new look labels it
   (LABELS, freeName), the letters in the folder of its path and a space after its name, so that the editor does not
   take the text for the language of the file the title names. `column`, when given, is the editor group it opens in. */
async function openContent(vscode, { title, text, wraps: asked = false, subscriptions, named = false, column } = {}) {
  const ws = vscode && vscode.workspace;
  const w = vscode && vscode.window;
  const body = typeof text === 'string' ? text.slice(0, MAX) : '';
  if (!body || !ws || !w || !vscode.Uri || typeof ws.openTextDocument !== 'function' || typeof w.showTextDocument !== 'function') return false;
  if (!registered.has(ws) && typeof ws.registerTextDocumentContentProvider === 'function') {
    const provider = ws.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: (uri) => texts.get(uri.query) || '' });
    registered.add(ws);
    if (Array.isArray(subscriptions)) subscriptions.push(provider);
  }
  const id = Math.random().toString(36).slice(2, 8);
  texts.set(id, body);
  while (texts.size > KEPT) texts.delete(texts.keys().next().value);
  const plain = String(title || 'Agent Tower').replace(/[\\/]/g, ' ').slice(0, 80);
  const where = named ? `/${id}/${freeName(vscode, LABELS.get(plain) || plain)} ` : `/${plain} (${id})`;
  let doc = await ws.openTextDocument(vscode.Uri.from({ scheme: SCHEME, path: where, query: id }));
  if (doc && doc.languageId === 'plaintext' && wraps(body, asked)) doc = await inLanguage(vscode, doc, WRAPPED_TEXT);
  await w.showTextDocument(doc, { preview: true, ...(column !== undefined ? { viewColumn: column } : {}) });
  return true;
}

/* Opens the documents at `uris`, the two sides of a diff of the changed parts alone, in CHANGED_PARTS, before the diff
   shows them. One the editor cannot open or set is left as it is. */
async function asChangedParts(vscode, uris) {
  const ws = vscode && vscode.workspace;
  if (!ws || typeof ws.openTextDocument !== 'function') return;
  await Promise.all((uris || []).map((uri) => Promise.resolve()
    .then(() => ws.openTextDocument(uri))
    .then((doc) => inLanguage(vscode, doc, CHANGED_PARTS))
    .catch(() => {})));
}

module.exports = { openContent, asChangedParts, partWraps, partTitle, claudeToolName, readsAsProse, wraps, freeName, SCHEME, WRAPPED_TEXT, CHANGED_PARTS };
