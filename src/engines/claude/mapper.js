// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's stream-json messages as the AgentEvents of src/engines/contract.js.
 *
 * With --include-partial-messages the program sends each model call twice over: as stream_event deltas while it
 * streams, and as one assistant message per content block once the block is complete. Text and reasoning come from
 * the deltas, so they show as they arrive; a block whose message streamed no deltas (a program run without that
 * option, a reply the program made up itself) comes from the assistant message instead, as do tool calls, whose whole
 * input only the assistant message has.
 *
 * A subagent's messages carry the id of the tool call that started it in parent_tool_use_id; they become `subagent`
 * events of that call, titled by the call's description. A subagent the program runs in the background answers its
 * call at once; it stays running until its task's notification, whose summary (its report) the `done` event carries.
 *
 * What the conversation leaves running or scheduled (background.js) becomes `background` events, for commands and
 * monitors in the background and for `claude --bg` sessions, and `pending` events, the whole list of what it still
 * waits for (src/engines/contract.js PendingItem), sent when the list changes; pendingNow() gives the list as it stands,
 * for the conversation to send once its program has started, and later lists are sent as they differ from it. A
 * scheduled prompt that fires shows as a command_lifecycle message with a
 * wakeup_source, which the conversation passes on here as well. check() reads the records of `claude --bg` sessions again (`jobs`, background.js
 * createJobs()); without `jobs` they are not followed. A command or a subagent that has run in the foreground for a few
 * seconds becomes a task of the program (task_started with is_backgrounded false), and a `foreground` event names its
 * call: from then until the call's result the conversation's runInBackground() can move it to the background.
 *
 * A permission request carries what allowing the call in the project grants (allowSessionOf()), from the program's
 * permission_suggestions: the rules and folders, and the settings file they are kept in.
 *
 * Every turn ends with a result message, which carries the stop reason, the whole session's cost so far and the
 * figures of each model. The program also begins turns on its own, and is reported as a turnStart with
 * `unsolicited: true` and, where it says what began it, the `origin` a replayed transcript gives (history.js):
 *   - another conversation's message (peer) and a subagent's report handed back (subagent-report) come as a replayed
 *     user message marked isSynthetic with an `origin`; it begins the turn, as the userMessage syntheticMessage() makes;
 *   - a scheduled prompt that fires (scheduled) comes as a command_lifecycle message with a wakeup_source and no text:
 *     its prompt is the one the CronCreate or ScheduleWakeup call that set it gave, found by what fired;
 *   - a background task that ended (task-notification) comes as a task_notification system message, and the program
 *     takes it up later like a message of its own: in the next model call of a turn that runs, or in a turn of its own
 *     once none runs. Its userMessage, the text noticeText() makes, waits for that. One the program takes up and
 *     answers with nothing (the end of a subagent whose report came as a message) ends with a result of no turns,
 *     which begins no turn here: its userMessage comes on its own, and the page puts it in the next turn.
 * Such a turn begins when the program says it starts (a command_lifecycle, init or status message while no turn runs),
 * not when its first content comes, so that its length is the program's.
 *
 * `notice` is an extra event for a warning the program showed the user (a model the organization does not allow, and
 * the model it used instead); the conversation logs it and does not pass it to the chat page.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createWork, durableJobs } = require('./background');

const PROVIDER = 'claude';
const AGENT_TOOLS = new Set(['Task', 'Agent']);
/* The tools that schedule a prompt, and the kinds of pending item (background.js) a scheduled prompt is. */
const SCHEDULERS = new Set(['CronCreate', 'ScheduleWakeup']);
const SCHEDULED_KINDS = new Set(['timer', 'loop', 'wakeUp']);
/* The kinds of task a call running in the foreground can be moved to the background as. */
const MOVABLE = new Set(['local_bash', 'local_agent']);
const INTERRUPTED = '[Request interrupted by user';
/* How a notice the engine sends the conversation begins (a background session's end, a command left running that
   stopped), as the Codex engine's and the chat page's NOTICE_HEAD: the program replays it as a message the user typed,
   and it is given as one nobody typed. */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
/* The output of a command run in the program itself (/model and the like), which goes to the user and not to the model. */
const LOCAL_OUTPUT = /^\s*<local-command-(?:stdout|stderr|caveat)>/;
/* How many ended subagents keep their titles, for messages of theirs that come after they ended. */
const ENDED_TITLES = 200;
const STOP = Object.freeze({ end_turn: 'endTurn', stop_sequence: 'endTurn', tool_use: 'endTurn', pause_turn: 'endTurn', max_tokens: 'maxTokens', refusal: 'refused' });

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const timeOf = (msg, now) => { const t = msg && Date.parse(msg.timestamp || msg.written_at || ''); return t > 0 ? t : now(); };

/* A tool's result as text; the program's <tool_use_error> wrapper around an error is left out. */
function resultText(content) {
  const text = typeof content === 'string' ? content : !Array.isArray(content) ? ''
    : content.map((p) => (p && p.type === 'text' ? String(p.text || '') : p && p.type === 'image' ? '[image]' : '')).filter(Boolean).join('\n');
  const m = /^\s*<tool_use_error>([\s\S]*)<\/tool_use_error>\s*$/.exec(text);
  return m ? m[1] : text;
}

function userText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((p) => p && p.type === 'text').map((p) => String(p.text || '')).join('\n');
}

/*
 * What a user record that nobody typed is, by what the program wrote on it: 'task-notification' (a background task
 * ended), 'subagent-report' (a subagent handed back its report, a peer message from a task of this conversation),
 * 'peer' (another conversation's message, sent with SendMessage), 'scheduled' (a scheduled prompt fired); '' for any
 * other record.
 */
function syntheticOrigin(rec) {
  if (!rec || typeof rec !== 'object') return '';
  const o = rec.origin && typeof rec.origin === 'object' ? rec.origin : {};
  if (o.kind === 'task-notification' || rec.turnOrigin === 'task_notification') return 'task-notification';
  if (o.kind === 'peer' || rec.turnOrigin === 'peer') return o.handback || o.senderTaskId ? 'subagent-report' : 'peer';
  if (rec.turnOrigin === 'scheduled' || rec.wakeupSource || rec.scheduledFireId || rec.scheduledTaskId) return 'scheduled';
  return '';
}

/* The Claude Code folder of the program's environment. */
const claudeFolder = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

/*
 * The session id of the conversation a peer message came from: Claude Code's record of the process that sent it
 * (sessions/<pid>.json in the Claude Code folder `dir`), while that record is there and is of the same process start;
 * '' otherwise.
 */
function peerSession(origin, dir) {
  const pid = origin ? Number(origin.verifiedPeerPid) : NaN;
  if (!dir || !Number.isInteger(pid) || pid <= 0) return '';
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(dir, 'sessions', `${pid}.json`), 'utf8')); } catch (_) { return ''; }
  if (!d || typeof d.sessionId !== 'string' || !d.sessionId) return '';
  if (origin.verifiedPeerProcStart && d.procStart && String(d.procStart) !== String(origin.verifiedPeerProcStart)) return '';
  return d.sessionId;
}

/*
 * The userMessage of a record of kind `kind` (syntheticOrigin()), as a transcript holds it or the program replays it:
 * `synthetic: true` with the `origin`. A peer message carries `from`, the sender's name, and `fromSession`, its session
 * id when Claude Code's folder `dir` still says it (peerSession()); a subagent's report has the report as its text and
 * the subagent's title as `from` (`title(taskId)`, else the program's name for it); a scheduled prompt carries
 * `wakeup`, what set it.
 */
function syntheticMessage(rec, kind, at, { title = () => '', dir = '' } = {}) {
  const o = rec.origin && typeof rec.origin === 'object' ? rec.origin : {};
  const report = kind === 'subagent-report' && typeof o.handbackReportText === 'string' && o.handbackReportText.trim() ? o.handbackReportText : '';
  const ev = { type: 'userMessage', text: report || userText(rec.message ? rec.message.content : undefined), at, synthetic: true, origin: kind };
  if (typeof rec.uuid === 'string' && rec.uuid) ev.messageId = rec.uuid;
  if (kind === 'scheduled') ev.wakeup = String(rec.wakeupSource || (rec.scheduledTaskId || rec.scheduledFireId ? 'cron' : ''));
  const name = typeof o.name === 'string' ? o.name : '';
  const from = kind === 'subagent-report' ? String(title(String(o.senderTaskId || o.from || '')) || name) : kind === 'peer' ? name : '';
  if (from) ev.from = from;
  if (kind === 'peer') { const s = peerSession(o, dir); if (s) ev.fromSession = s; }
  return ev;
}

/* How a task's end is told in its notice. */
const ENDED = Object.freeze({ completed: 'finished', failed: 'failed', killed: 'was stopped', stopped: 'was stopped' });

/*
 * The text of the notice the program gives the model when a background task ends, as its transcript writes it, from
 * the task_notification system message: the task, its status and its summary. A subagent's summary is `Agent "<title>"
 * finished` as the transcript has it, the message's own summary being its report or a note that the report came as a
 * message.
 */
function noticeText(msg, task) {
  const status = String(msg.status || 'completed');
  const agent = (task && task.type === 'local_agent') || !!msg.handback || msg.summary_is_report === true;
  const title = String(msg.description || (task && task.title) || '').replace(/\s+/g, ' ').trim();
  const summary = agent && title ? `Agent "${title}" ${ENDED[status] || status}` : String(msg.summary || '').trim();
  const lines = ['<task-notification>', `<task-id>${msg.task_id}</task-id>`];
  if (msg.tool_use_id) lines.push(`<tool-use-id>${msg.tool_use_id}</tool-use-id>`);
  lines.push(`<status>${status}</status>`);
  if (summary) lines.push(`<summary>${summary}</summary>`);
  lines.push('</task-notification>');
  return lines.join('\n');
}

/* A prompt's first line with its spaces as one, as background.js labels a scheduled prompt. */
const promptLine = (s) => (String(s || '').split('\n').map((l) => l.trim()).find(Boolean) || '').replace(/\s+/g, ' ');

/* A ProviderError for a failed turn, from the HTTP status of the model call and the program's error text. */
function errorOf(result) {
  const words = Array.isArray(result.errors) && result.errors.length ? result.errors.join('\n')
    : typeof result.result === 'string' && result.result ? result.result : 'Claude Code ended the turn with an error.';
  const status = num(result.api_error_status);
  if (status === 401 || status === 403 || /authenticat|log ?in|credential|api key/i.test(words) && !status) return { kind: 'auth', message: words };
  if (status === 429) return { kind: 'throttled', message: words };
  if (/prompt is too long|context (?:length|window)|too many tokens/i.test(words)) return { kind: 'contextTooLong', message: words };
  if (status === 400 || status === 404 || status === 422) return { kind: 'badRequest', message: words };
  if (/refus/i.test(words)) return { kind: 'refused', message: words };
  return { kind: 'unavailable', message: words };
}

/* The usage figures of one model call; contextUsed is its input, cache and output tokens together. */
function usageOf(u) {
  const input = num(u.input_tokens), output = num(u.output_tokens);
  const cacheRead = num(u.cache_read_input_tokens), cacheWrite = num(u.cache_creation_input_tokens);
  return { input, output, cacheRead, cacheWrite, contextUsed: input + cacheRead + cacheWrite + output };
}

/* Where a permission rule is kept, as Claude Code's own prompt names each destination, and the settings file. */
const DESTINATIONS = Object.freeze({
  localSettings: { where: 'this project (just you)', file: '.claude/settings.local.json' },
  projectSettings: { where: 'this project (shared)', file: '.claude/settings.json' },
  userSettings: { where: 'all projects', file: '~/.claude/settings.json' },
  session: { where: 'this session', file: '' },
  cliArg: { where: 'startup options', file: '' },
});
/*
 * The permission updates that allowing a call in the project applies: the program's permission_suggestions, without
 * a switch of permission mode when rules are suggested, as Claude Code's own prompt does.
 */
function grantOf(suggestions) {
  const list = (Array.isArray(suggestions) ? suggestions : []).filter((s) => s && typeof s === 'object' && typeof s.type === 'string');
  const rules = list.some((s) => (s.type === 'addRules' || s.type === 'replaceRules') && Array.isArray(s.rules) && s.rules.length);
  return rules ? list.filter((s) => s.type !== 'setMode') : list;
}

/* A rule as Claude Code's settings write it: Bash(npm test *), or the tool's name alone for the whole tool. */
const ruleText = (r) => (r && r.toolName ? (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : String(r.toolName)) : '');

/*
 * What allowing a call in the project grants (PermissionRequest.allowSession in src/engines/contract.js), from the
 * updates grantOf() applies; null when none of them is a rule, a folder or a mode, which is all it can name.
 *   label        one line naming what is allowed and where it is kept, without a verb: "Bash(npm test *) for this
 *                project (just you)"
 *   rules        each rule as the settings file writes it
 *   directories  folders the call gets access to
 *   mode         a permission mode the conversation switches to
 *   destination  the program's name for where it is kept: localSettings, projectSettings, userSettings, session
 *   where, file  that place as the user would say it, and the settings file it is written to ('' when none)
 */
function allowSessionOf(suggestions) {
  const granted = grantOf(suggestions);
  if (!granted.length) return null;
  const rules = [], directories = [];
  let mode = '', destination = '';
  /* Rules, folders and a mode are what the label can name; another kind of update is applied all the same. */
  for (const s of granted) {
    if (s.type === 'setMode') { if (typeof s.mode === 'string') mode = s.mode; continue; }
    if (s.type !== 'addRules' && s.type !== 'replaceRules' && s.type !== 'addDirectories') continue;
    if (!destination && typeof s.destination === 'string') destination = s.destination;
    if (s.type === 'addDirectories') { for (const d of Array.isArray(s.directories) ? s.directories : []) if (typeof d === 'string' && d) directories.push(d); }
    else for (const r of Array.isArray(s.rules) ? s.rules : []) { const t = ruleText(r); if (t && !rules.includes(t)) rules.push(t); }
  }
  if (!rules.length && !directories.length && !mode) return null;
  if (!destination) destination = (granted.find((s) => typeof s.destination === 'string') || {}).destination || 'session';
  const place = DESTINATIONS[destination] || { where: destination, file: '' };
  const named = rules.length === 1 ? rules[0] : rules.length === 2 ? `${rules[0]} and ${rules[1]}` : rules.length ? `${rules[0]} and ${rules.length - 1} more` : '';
  const folders = directories.length === 1 ? directories[0] : directories.length ? `${directories.length} directories` : '';
  const modeWords = mode === 'acceptEdits' ? 'all edits and deletes this session' : mode === 'default' ? 'switching back to normal mode' : mode ? `${mode} mode this session` : '';
  const access = destination === 'session' ? 'access' : 'lasting access';
  let label;
  if (named) label = `${named} for ${place.where}${folders ? `, and ${access} to ${folders}` : ''}`;
  else if (folders) label = `access to ${folders} for ${place.where}${mode === 'acceptEdits' ? `, and ${modeWords}` : ''}`;
  else label = modeWords;
  const out = { label, rules, directories, destination, where: place.where, file: place.file };
  if (mode) out.mode = mode;
  return out;
}

/* The PermissionRequest (src/engines/contract.js) of a can_use_tool request. */
function permissionOf(req) {
  const out = requestOf(req);
  const allowSession = allowSessionOf(req.permission_suggestions);
  if (allowSession) out.allowSession = allowSession;
  return out;
}

function requestOf(req) {
  const tool = String(req.tool_name || '');
  const input = req.input && typeof req.input === 'object' ? req.input : {};
  const summary = String(req.description || req.decision_reason || req.display_name || tool);
  const file = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : '';
  if (tool === 'Write') return { kind: 'write', tool, summary, path: file, detail: req.decision_reason || undefined };
  if (tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
    const out = { kind: 'edit', tool, summary, path: file, detail: req.decision_reason || undefined };
    if (tool === 'Edit' && typeof input.old_string === 'string' && typeof input.new_string === 'string') {
      out.diff = { path: file, before: input.old_string, after: input.new_string };
    }
    return out;
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    return { kind: 'command', tool, summary: String(input.description || summary), command: String(input.command || ''), detail: req.decision_reason || undefined };
  }
  if ((tool === 'Read' || tool === 'Glob' || tool === 'Grep') && req.blocked_path) {
    return { kind: 'read-outside', tool, summary, path: String(req.blocked_path), detail: req.decision_reason || undefined };
  }
  return { kind: 'other', tool, summary, detail: JSON.stringify(input) };
}

/*
 * One mapper per conversation. `now` stamps the events of a message that has no timestamp. `newTurnId()` names a turn
 * the program began. `jobs` follows the `claude --bg` sessions the conversation starts (background.js createJobs()),
 * and `durable(cwd, sessionId)` gives the durable prompts the program takes up again as it starts. `claudeDir` is the
 * Claude Code folder whose sessions/ records name the conversation a peer message came from.
 */
function createMapper({ now = Date.now, newTurnId = () => `turn_${Date.now().toString(36)}`, jobs = null, durable = durableJobs, claudeDir = claudeFolder } = {}) {
  const state = { sessionId: '', model: '', permissionMode: '', tools: [], contextWindow: 0, costSoFar: null, cwd: '' };
  const work = createWork({ now, jobs });
  /* The last pending list sent, as JSON; null before the first. */
  let pendingKey = null;
  let seeded = false;
  let turn = null;
  /* When the program said it starts a turn of its own while none ran; 0 when it has not. */
  let opening = 0;
  /* The notices of background tasks that ended, not yet taken up by the program: { ev, during, runId }, `during` the
     turn that ran when it came ('' for none). */
  let notices = [];
  /* Tasks by id, from task_started: { title, type }, for the notice of their end and the report of a subagent. */
  const tasks = new Map();
  /* The prompts the conversation scheduled, latest last: { kind 'cron' | 'wake', prompt, label }. */
  const prompts = [];
  const streamed = new Set();
  const subagents = new Map();
  /* The titles of subagents that ended, by their call's id, oldest first. */
  const ended = new Map();
  const forget = (id) => {
    const sub = subagents.get(id);
    if (sub) { ended.delete(id); ended.set(id, sub.title); if (ended.size > ENDED_TITLES) ended.delete(ended.keys().next().value); }
    subagents.delete(id);
  };
  /* The context size of the conversation's last model call; the result message's usage covers the whole turn and
     does not give it. */
  let lastContext = 0;
  /* Each model call's usage as message_start gave it, by message, for the message_delta that may give only output. */
  const started = new Map();
  /* The message whose text came last, by parent, while nothing else came after it: the next message's text in the
     same turn starts a paragraph of its own instead of running on. */
  const lastText = new Map();
  const textOf = (msg, key, delta) => {
    const parent = msg.parent_tool_use_id || '';
    const prev = lastText.get(parent);
    lastText.set(parent, key);
    return prev && prev !== key ? `\n\n${delta}` : delta;
  };

  /* A message_delta's usage, with the input and cache figures message_start gave where it has none of its own. */
  const mergedUsage = (key, u) => {
    const first = started.get(key) || {};
    const out = { ...first };
    for (const [k, v] of Object.entries(u || {})) if (typeof v === 'number' && (v > 0 || !(k in out))) out[k] = v;
    return out;
  };

  /* Sends the notices `which` picks, in the order they came, and keeps the rest. */
  const flushNotices = (out, which) => {
    const keep = [];
    for (const n of notices) { if (which(n)) out.push(n.ev); else keep.push(n); }
    notices = keep;
  };

  /*
   * Begins a turn the program began, at the time it said it starts when it said so. `origin` names what began one of
   * its own; without one, a turn the program began by itself is taken to be for the notices of tasks that ended while
   * none ran, which come in it.
   */
  const begin = (out, at, unsolicited, origin = '') => {
    if (turn) return;
    lastText.clear();
    turn = { id: newTurnId(), interrupted: false };
    const from = unsolicited && opening && opening < at ? opening : at;
    opening = 0;
    const own = unsolicited && !origin && notices.some((n) => !n.during);
    const ev = { type: 'turnStart', turnId: turn.id, at: from, modelId: state.model ? `${PROVIDER}/${state.model}` : undefined };
    if (unsolicited) ev.unsolicited = true;
    if (origin || own) ev.origin = origin || 'task-notification';
    out.push(ev);
    if (own) flushNotices(out, (n) => !n.during);
  };

  /* A new model call of the turn that runs takes up the notices that came during it. */
  const nextCall = (out) => { if (turn && notices.length) flushNotices(out, (n) => n.during === turn.id); };

  /* What a scheduled prompt that fired asked, from what firing it took off the conversation's list; '' when unknown. */
  const firedPrompt = (source, before, after) => {
    const key = (p) => `${p.kind}|${p.label}|${p.until || ''}`;
    const left = new Set(after.map(key));
    const gone = before.filter((p) => !left.has(key(p)));
    const kind = source === 'loop_wakeup' ? 'wake' : 'cron';
    const mine = prompts.filter((p) => p.kind === kind);
    for (const g of gone) {
      const label = String(g.label || '');
      const cut = label.endsWith('…') ? label.slice(0, -1) : '';
      const hit = [...mine].reverse().find((p) => p.label === label || promptLine(p.prompt) === label || (cut && promptLine(p.prompt).startsWith(cut)));
      if (hit) return hit.prompt;
    }
    if (kind === 'wake' && mine.length) return mine[mine.length - 1].prompt;
    if (mine.length === 1) return mine[0].prompt;
    return gone.length ? String(gone[0].label || '') : '';
  };

  const wrap = (msg, ev) => {
    const parent = msg.parent_tool_use_id;
    if (!parent) return ev;
    const sub = subagents.get(parent) || (ended.has(parent) ? { title: ended.get(parent) } : { title: 'Subagent' });
    return { type: 'subagent', childId: parent, title: sub.title, status: 'running', toolId: parent, event: ev };
  };

  const onStream = (msg, out, at) => {
    const ev = msg.event || {};
    const key = `${msg.parent_tool_use_id || ''}:${msg.api_message_id || ''}`;
    if (ev.type === 'message_start' && ev.message && typeof ev.message.model === 'string' && !msg.parent_tool_use_id && !state.model) state.model = ev.message.model;
    if (ev.type === 'message_start' && ev.message && ev.message.usage && !msg.parent_tool_use_id) started.set(key, ev.message.usage);
    if (ev.type === 'message_start' && !msg.parent_tool_use_id) nextCall(out);
    if (ev.type === 'content_block_delta' && ev.delta) {
      const d = ev.delta;
      if (d.type === 'text_delta' && d.text) { begin(out, at, true); streamed.add(key); out.push(wrap(msg, { type: 'text', delta: textOf(msg, key, String(d.text)) })); }
      else if (d.type === 'thinking_delta' && d.thinking) { begin(out, at, true); streamed.add(key); out.push(wrap(msg, { type: 'reasoning', delta: String(d.thinking) })); }
    }
    if (ev.type === 'message_delta' && ev.usage && !msg.parent_tool_use_id) {
      const u = usageOf(mergedUsage(key, ev.usage));
      out.push({ type: 'usage', ...u, ...(state.contextWindow ? { contextWindow: state.contextWindow } : {}) });
    }
  };

  const onAssistant = (msg, out, at) => {
    const m = msg.message || {};
    const key = `${msg.parent_tool_use_id || ''}:${m.id || ''}`;
    if (!msg.parent_tool_use_id) nextCall(out);
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (!b) continue;
      if (b.type === 'tool_use' && SCHEDULERS.has(b.name) && !msg.parent_tool_use_id && b.input && typeof b.input.prompt === 'string' && b.input.prompt) {
        const wake = b.name === 'ScheduleWakeup';
        prompts.push({ kind: wake ? 'wake' : 'cron', prompt: b.input.prompt, label: (wake && String(b.input.reason || '').replace(/\s+/g, ' ').trim()) || promptLine(b.input.prompt) });
        if (prompts.length > 50) prompts.shift();
      }
      if (b.type === 'text' && b.text && !streamed.has(key)) { begin(out, at, true); out.push(wrap(msg, { type: 'text', delta: textOf(msg, key, String(b.text)), at })); }
      else if (b.type === 'thinking' && b.thinking && !streamed.has(key)) { begin(out, at, true); out.push(wrap(msg, { type: 'reasoning', delta: String(b.thinking), at })); }
      else if (b.type === 'tool_use') {
        begin(out, at, true);
        lastText.delete(msg.parent_tool_use_id || '');
        const input = b.input && typeof b.input === 'object' ? b.input : {};
        work.call(b.id, b.name, input);
        if (AGENT_TOOLS.has(b.name)) {
          const title = String(input.description || input.subagent_type || 'Subagent');
          subagents.set(b.id, { title });
          out.push({ type: 'toolCall', id: String(b.id), name: String(b.name), input, at });
          out.push({ type: 'subagent', childId: String(b.id), title, status: 'running', toolId: String(b.id) });
        } else out.push(wrap(msg, { type: 'toolCall', id: String(b.id), name: String(b.name), input, at }));
      }
    }
  };

  const onUser = (msg, out, at) => {
    const m = msg.message || {};
    const content = m.content;
    if (msg.isReplay) {
      const text = userText(content);
      if (!text || text.startsWith(INTERRUPTED)) return;
      /* A local command's output, and a model change the program carried out for the chat page as if /model had been
         typed, are not messages of the user's (history.js leaves them out of a replay too). */
      if (LOCAL_OUTPUT.test(text) || msg.noCommandRan === true) return;
      /* Another conversation's message or a subagent's report: it begins a turn of its own when none runs. */
      const kind = msg.isSynthetic ? syntheticOrigin(msg) : '';
      if (kind) {
        const ev = syntheticMessage(msg, kind, at, { title: (id) => (tasks.get(id) || {}).title || '', dir: claudeDir() });
        const sent = Date.parse(msg.timestamp || '');
        if (!turn && sent > 0 && (!opening || sent < opening)) opening = sent;
        begin(out, at, true, kind);
        out.push(ev);
        return;
      }
      const ev = { type: 'userMessage', text, at, messageId: msg.uuid || undefined };
      if (msg.isSynthetic || text.startsWith(NOTICE_HEAD)) ev.synthetic = true;
      out.push(ev);
      return;
    }
    if (!Array.isArray(content)) return;
    const results = content.filter((b) => b && b.type === 'tool_result');
    /* tool_use_result is the program's own account of the call, given for a message that answers one call. */
    const meta = results.length === 1 && msg.tool_use_result && typeof msg.tool_use_result === 'object' ? msg.tool_use_result : null;
    for (const b of results) {
      const id = String(b.tool_use_id || '');
      const ev = { type: 'toolResult', id, content: resultText(b.content), isError: b.is_error === true, at };
      if (subagents.has(id) && !msg.parent_tool_use_id) {
        out.push(ev);
        const async = !!meta && (meta.isAsync === true || meta.status === 'async_launched');
        if (b.is_error !== true && (async || work.isBackground(id))) subagents.get(id).background = true;
        else {
          out.push({ type: 'subagent', childId: id, title: subagents.get(id).title, status: b.is_error === true ? 'failed' : 'done', toolId: id });
          forget(id);
        }
      } else out.push(wrap(msg, ev));
      take(work.result(id, { meta, text: ev.content, isError: ev.isError }), out);
    }
  };

  /* The events of background.js, with a subagent's end as a `subagent` event of the call that started it; `report`,
     when given, is the summary of the subagent that ended. */
  const take = (evs, out, report = '') => {
    for (const ev of evs) {
      if (ev.type !== 'subagentEnd') { out.push(ev); continue; }
      const sub = subagents.get(ev.toolId);
      const done = { type: 'subagent', childId: ev.toolId, title: (sub && sub.title) || ev.title || 'Subagent', status: ev.status, toolId: ev.toolId };
      if (report || ev.summary) done.summary = report || ev.summary;
      if (ev.status === 'failed' && ev.summary) done.error = ev.summary;
      forget(ev.toolId);
      out.push(done);
    }
  };

  /* A `pending` event when the list differs from the one sent last; an empty one is not sent before any other. */
  const notePending = (out) => {
    const items = work.pending();
    const key = JSON.stringify(items);
    if (key === pendingKey || (pendingKey === null && !items.length)) return;
    pendingKey = key;
    out.push({ type: 'pending', items });
  };

  const onResult = (msg, out, at) => {
    /* The program took up something it answers with nothing, such as the notice of a subagent whose report came as a
       message: no turn, and that notice comes on its own. */
    if (!turn && msg.num_turns === 0 && msg.subtype === 'success' && msg.is_error !== true) {
      if (typeof msg.total_cost_usd === 'number') state.costSoFar = num(msg.total_cost_usd);
      opening = 0;
      const run = msg.origin && typeof msg.origin === 'object' ? String(msg.origin.runId || '') : '';
      const mine = run ? notices.filter((n) => n.runId === run) : [];
      const first = mine[0] || notices.find((n) => !n.during) || notices[0];
      if (first) flushNotices(out, (n) => n === first);
      return;
    }
    begin(out, at, true);
    const usage = msg.modelUsage && typeof msg.modelUsage === 'object' ? msg.modelUsage : {};
    const mine = usage[state.model] || Object.values(usage)[0];
    if (mine && num(mine.contextWindow)) state.contextWindow = num(mine.contextWindow);
    const total = num(msg.total_cost_usd);
    const cost = state.costSoFar === null || total < state.costSoFar ? total : total - state.costSoFar;
    state.costSoFar = total;
    out.push({ type: 'usage', ...usageOf(msg.usage || {}), contextUsed: lastContext, ...(state.contextWindow ? { contextWindow: state.contextWindow } : {}), costUsd: cost });
    const aborted = turn.interrupted || /^aborted/.test(String(msg.terminal_reason || ''));
    let reason, error;
    if (aborted) reason = 'aborted';
    else if (msg.is_error || msg.subtype !== 'success') { reason = 'error'; error = errorOf(msg); }
    else reason = STOP[msg.stop_reason] || 'endTurn';
    const ev = { type: 'turnEnd', turnId: turn.id, reason, at };
    if (error) ev.error = error;
    out.push(ev);
    turn = null;
    opening = 0;
    streamed.clear();
    /* What came during the turn and its calls did not take up waits for the next turn, as one that came between turns. */
    for (const n of notices) n.during = '';
  };

  /* A task_notification of a task that ran in the background (or one not seen starting): the program tells the model
     of its end, and a notice waits for it to do so. */
  const noteEnd = (msg, at) => {
    const task = tasks.get(msg.task_id);
    const toolId = typeof msg.tool_use_id === 'string' ? msg.tool_use_id : '';
    if (task && !task.background && !work.isBackground(toolId)) return;
    const ev = { type: 'userMessage', text: noticeText(msg, task), at, synthetic: true, origin: 'task-notification' };
    notices.push({ ev, during: turn ? turn.id : '', runId: typeof msg.run_id === 'string' ? msg.run_id : '' });
    if (notices.length > 100) notices.shift();
  };

  /*
   * The program starts on something it was sent or scheduled. A scheduled prompt that fires (`wakeup_source`) begins
   * a turn of its own, with the prompt the program does not repeat here as its message.
   */
  const onStarted = (msg, out, at) => {
    if (!turn && !opening) opening = at;
    if (typeof msg.wakeup_source !== 'string') return;
    const scheduled = (l) => (Array.isArray(l) ? l : []).filter((p) => p && SCHEDULED_KINDS.has(p.kind));
    /* The list as last worked out: working it out again here would move a recurring prompt's time on before it fired. */
    let before = [];
    try { before = scheduled(JSON.parse(pendingKey || '[]')); } catch (_) { before = []; }
    work.fired(msg.wakeup_source);
    const prompt = firedPrompt(msg.wakeup_source, before, scheduled(work.pending()));
    begin(out, at, true, 'scheduled');
    const ev = { type: 'userMessage', text: prompt, at, synthetic: true, origin: 'scheduled', wakeup: msg.wakeup_source };
    if (typeof msg.command_uuid === 'string' && msg.command_uuid) ev.messageId = msg.command_uuid;
    out.push(ev);
  };

  const onSystem = (msg, out, at) => {
    const s = msg.subtype;
    if (!turn && !opening && (s === 'init' || (s === 'status' && msg.status === 'requesting'))) opening = at;
    if (s === 'init') {
      if (typeof msg.session_id === 'string') state.sessionId = msg.session_id;
      if (typeof msg.model === 'string') state.model = msg.model;
      if (typeof msg.permissionMode === 'string') state.permissionMode = msg.permissionMode;
      if (Array.isArray(msg.tools)) state.tools = msg.tools.slice();
      if (typeof msg.cwd === 'string') state.cwd = msg.cwd;
      if (!seeded && state.cwd && state.sessionId && typeof durable === 'function') {
        seeded = true;
        let list = [];
        try { list = durable(state.cwd, state.sessionId) || []; work.scheduled(list); } catch (_) { /* none read */ }
        for (const j of Array.isArray(list) ? list : []) if (j && typeof j.prompt === 'string' && j.prompt) prompts.push({ kind: 'cron', prompt: j.prompt, label: promptLine(j.prompt) });
      }
    } else if (s === 'task_started' || s === 'task_updated' || s === 'task_notification' || s === 'background_tasks_changed') {
      /* A command or a subagent that has run in the foreground for a few seconds becomes a task the program can move
         to the background (the conversation's runInBackground()). */
      if (s === 'task_started' && msg.is_backgrounded === false && msg.skip_transcript !== true && MOVABLE.has(msg.task_type)
        && typeof msg.tool_use_id === 'string' && msg.tool_use_id) out.push({ type: 'foreground', toolId: msg.tool_use_id, at });
      if (s === 'task_started' && typeof msg.task_id === 'string') {
        const was = tasks.get(msg.task_id) || {};
        tasks.set(msg.task_id, { title: String(msg.description || was.title || ''), type: String(msg.task_type || was.type || ''), background: msg.is_backgrounded === true || !!was.background });
        if (tasks.size > 200) tasks.delete(tasks.keys().next().value);
      }
      if (s === 'task_updated' && typeof msg.task_id === 'string' && msg.patch && msg.patch.is_backgrounded === true && tasks.has(msg.task_id)) tasks.get(msg.task_id).background = true;
      if (s === 'task_notification' && typeof msg.task_id === 'string') noteEnd(msg, at);
      /* A subagent that handed back its report: the report, not the note that it came as a message, is its summary. */
      const report = s === 'task_notification' && msg.handback_report && typeof msg.handback_report.text === 'string' ? msg.handback_report.text : '';
      take(work.system(msg), out, report);
    } else if (s === 'commands_changed' && Array.isArray(msg.commands)) {
      out.push({ type: 'commands', commands: commandsOf(msg.commands) });
    } else if (s === 'status' && msg.status === 'compacting') {
      out.push({ type: 'compaction', status: 'running' });
    } else if (s === 'compact_boundary') {
      out.push({ type: 'compaction', status: 'completed', id: msg.uuid || undefined });
    } else if (s === 'api_retry') {
      const ev = { type: 'retry', attempt: num(msg.attempt), at };
      if (num(msg.retry_delay_ms)) ev.waitMs = num(msg.retry_delay_ms);
      if (msg.error_status || msg.error) ev.error = errorOf({ api_error_status: msg.error_status, result: typeof msg.error === 'string' ? msg.error : '' });
      out.push(ev);
    } else if (s === 'informational' && typeof msg.content === 'string' && msg.content) {
      out.push({ type: 'notice', level: msg.level === 'warning' || msg.level === 'error' ? msg.level : 'info', text: msg.content, at });
    }
  };

  return {
    state,
    /* Sets the id of a turn the conversation began with a message, or '' when none runs. */
    startTurn(turnId) { turn = { id: turnId, interrupted: false }; opening = 0; lastText.clear(); },
    /* Marks the turn as stopped from here, so that its end is reported as aborted whatever the program says. */
    interrupted() { if (turn) turn.interrupted = true; },
    get turnId() { return turn ? turn.id : ''; },
    feed(msg) {
      const out = [];
      if (!msg || typeof msg !== 'object') return out;
      const at = timeOf(msg, now);
      if (msg.type === 'stream_event') {
        onStream(msg, out, at);
        const u = msg.event && msg.event.type === 'message_delta' && !msg.parent_tool_use_id && msg.event.usage;
        if (u) lastContext = usageOf(mergedUsage(`${msg.parent_tool_use_id || ''}:${msg.api_message_id || ''}`, u)).contextUsed;
        return out;
      }
      if (msg.type === 'assistant') onAssistant(msg, out, at);
      else if (msg.type === 'user') onUser(msg, out, at);
      else if (msg.type === 'result') onResult(msg, out, at);
      else if (msg.type === 'system') onSystem(msg, out, at);
      else if (msg.type === 'command_lifecycle' && msg.state === 'started') onStarted(msg, out, at);
      notePending(out);
      return out;
    },
    /* Reads the records of the `claude --bg` sessions again and works out when scheduled prompts are due; the events of
       what changed. */
    check() {
      const out = [];
      take(work.check(), out);
      notePending(out);
      return out;
    },
    /* Whether check() can still learn something from the records of `claude --bg` sessions. */
    watching: () => work.watching(),
    /* What stopping item `id` stops: background.js stoppable(), for stop.js. */
    stoppable: (id) => work.stoppable(id),
    /* The program has exited: what ran in its process ended with it, and its prompts other than durable ones. */
    processEnded() {
      const out = [];
      take(work.ended(), out);
      for (const [id, sub] of [...subagents]) if (sub.background) { out.push({ type: 'subagent', childId: id, title: sub.title, status: 'stopped', toolId: id }); subagents.delete(id); }
      /* The notices it did not take up were never given to the model. */
      notices = [];
      opening = 0;
      notePending(out);
      return out;
    },
    /* What the conversation waits for now, as a `pending` event, taken as sent. */
    pendingNow() {
      const items = work.pending();
      pendingKey = JSON.stringify(items);
      return { type: 'pending', items };
    },
  };
}

function commandsOf(list) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === 'string' && c.name)
    .map((c) => ({ name: c.name, description: String(c.description || '') }));
}

module.exports = { PROVIDER, NOTICE_HEAD, createMapper, permissionOf, grantOf, allowSessionOf, errorOf, commandsOf, resultText, userText, usageOf, syntheticOrigin, syntheticMessage, noticeText, peerSession };
