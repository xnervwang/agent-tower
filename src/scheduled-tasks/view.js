// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Scheduled tasks view, a webview alone in a tab of its own in the bottom panel (package.json's container
 * agentTowerScheduledTasks), shown while agentTower.chat.scheduledTasks is on, as it is by default. It lists the tasks the conversation host's scheduler keeps (every project's on
 * this machine), grouped by the folder each runs in, the folders of this window first (on Windows and macOS names
 * that differ only in case are one folder, groupKeyOf); each task's number (#3, the
 * scheduler's, schedules.list `number`) before its name, which keeps its room in a narrow view where the name gives
 * way, and none for a task that holds none yet; under each task the conversation
 * it sends its prompt to, its next time in the task's own zone, how often it runs (words.js frequencyOf), and how its
 * last run ended; a one-time task that has run, or was missed, says how long it stays before the scheduler removes it
 * (schedules.list removeAt; agentTower.chat.scheduledTasksRemoveOneTimeAfterDays). Each task can be run now,
 * paused or resumed, edited and deleted; Pause All at the top pauses every one, and Resume All beside it resumes the
 * ones the last Pause All paused that are still paused so (schedules.list pausedAll), greyed out with why while there
 * are none. A task that waits for the user's
 * approval, as one a model asked for does, has Approve and Reject under it. A task's arrow shows its latest runs,
 * and showing them marks them seen. Runs nobody has seen yet are counted on the task, and a run that failed, was
 * skipped or whose end is not known, or a task the scheduler paused by itself, is drawn in the theme's warning or error
 * colour; a one-time task that has run says so in the colour of how that run ended.
 *
 * Each folder's group folds. Its head is one button, the arrow of the Conversations list's sections before the folder's
 * name (src/page/session-list-page.js), which a click, Enter or Space turns: folded, the group's tasks are not drawn,
 * and the head says how many tasks it has and, drawn as a task's count of unseen results is, how many things in it wait
 * to be looked at (lookOf: run results not seen, a task the scheduler paused by itself that has none, a task waiting for
 * approval), with no count when nothing does; open, the head is as it was. Which groups are folded is the window's
 * (window.js keeps them by folder); every group starts open.
 *
 * A task that runs a command (kind 'command') names its command in place of a conversation, a terminal's mark before
 * its first COMMAND_SHOWN characters (the whole line and its folder in the hover text), and whom it wakes: nobody, or
 * the conversation it wakes, which a click opens, or the folder and agent of the new conversation it starts each time,
 * and when (words.js wakeWhenText); it is grouped by its command's folder. Under it, results that wait to reach the
 * conversation, are held, or were not delivered say so (words.js wakeRowText), and each run says what became of its
 * wake (words.js wakeRunText), a run whose wake started a conversation with Open Conversation as a prompt task's run
 * has. One that wakes a new conversation each time is shown only while the host says those are off (schedules.list
 * newConversations). While its command runs, its row says for how long, with Stop; its last run says how
 * the command ended and how long it ran (words.js outcomeOf, durationText), and Open Log opens the latest log there is.
 * Each run says the same, with Open Log, or that its log was deleted, and when its command left processes running, the
 * files its command names changed since the run before, or its log could not be written. While the host says command
 * tasks are off (schedules.list commands, agentTower.chat.scheduledCommands) such a task is shown only, and can be
 * deleted.
 *
 * A task's Show All Runs, with its other buttons, opens the tab of its whole history (history.js), which draws each run
 * as the arrow does (runOf, runHtml); a window that is not trusted shows it too, and a task this build leaves alone.
 *
 * A task that starts a new conversation each time names the folder and the agent in place of a conversation, and each of
 * its runs that started one has Open Conversation, which opens that one (its record's conversationKey). One whose new
 * conversations are temporary names them so; a run says how long its conversation has left while it counts down, and
 * once it was deleted says so in place of Open Conversation, its result and summary kept (the run's `temporary`, which
 * schedules.list and schedules.history add, src/agent-host/schedule-temps.js). While the host says those tasks are off (schedules.list
 * newConversations, agentTower.chat.scheduledNewConversations) such a task is shown only, and can be deleted.
 *
 * Above the list, while agentTower.chat.runInBackground is off, the view says that no task runs. While no host answers
 * it says so, and why when it knows: the user stopped the background conversations, or the host runs a build with no
 * scheduler, each with Restart Background Process; the tasks it listed last stay on the page with their buttons greyed
 * out.
 *
 * The top row has, after New Task, Pause All and Resume All, the toggle button Run While Closed (closedToggle): pressed while the
 * user allows Agent Tower to have the system start the host while VS Code is closed (src/agent-host/autostart.js), the
 * answer the window keeps; a click gives the other answer. Its hover text says how the system starts the host there.
 * While a task wants that entry and it could not be made, a line of its own right under the row says why, with Try
 * Again (entryLine); there is no line otherwise. Pressed, a check mark comes before its words. In a view too narrow for
 * the row the button shows an icon in place of its words, the codicon server-process (CLOSED_ICON). The button's words, its hover text, how often a task runs and how long a one-time task stays follow VS
 * Code's display language (text.js); the rest of the view is English.
 *
 * What it draws comes from model(), which the tests read too; body() makes the page's HTML from it; create() registers
 * the view and hands each click to its owner (src/scheduled-tasks/window.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const words = require('./words');
const { textFor } = require('./text');
const { FORMAT, nextRuns } = require('./from-core');
const { pageUri } = require('../page-mark');

const VIEW = 'agentTower.scheduledTasks';
/* The folder of the codicon font and its style sheet, which the package ships (build/pack.sh): the toggle's icons. */
const CODICONS = path.join(__dirname, '..', '..', 'node_modules', '@vscode', 'codicons', 'dist');
/* How much of a command a row shows. */
const COMMAND_SHOWN = 60;
/* How many of a task's runs its arrow shows (the scheduler gives the latest five). */
const RUNS_SHOWN = 5;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function agoOf(ms, at) {
  if (!at) return '';
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

/* Folder names as `platform` compares them: with its path functions, and without case on Windows and macOS, whose file
   systems ignore it by default (as window.js newFolders and form.js within() compare them), with case elsewhere. A
   conversation on Windows can record C:\work while VS Code names the window's folder c:\work; both are one folder. */
const pathsOf = (platform) => (platform === 'win32' ? path.win32 : path.posix);
const foldOf = (platform) => (platform === 'win32' || platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s);
const realish = (p, platform = process.platform) => pathsOf(platform).resolve(String(p || ''));
const sameName = (p, platform = process.platform) => foldOf(platform)(realish(p, platform));
const inside = (child, parent, platform = process.platform) => {
  const sep = pathsOf(platform).sep, c = sameName(child, platform), p = sameName(parent, platform);
  return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep);
};
/* The folder task `task` runs in (its command's for one that runs a command, else its conversation's), '' for none. */
const folderOf = (task) => {
  const t = task || {};
  return String((t.kind === 'command' ? (t.command && typeof t.command === 'object' ? t.command.cwd : '') : (t.target && t.target.cwd)) || '');
};
/* The key of the group task `task` goes in, its folder as `platform` compares names: '' for one with no folder. Tasks
   whose folders differ only in case on Windows and macOS share a group. The window keeps a group's fold by this key. */
function groupKeyOf(task, platform = process.platform) {
  const folder = folderOf(task);
  return folder ? sameName(folder, platform) : '';
}
/* What a folded group's head counts as waiting to be looked at, from its tasks, each { unseen (its runs not seen),
   waits (it waits for approval), readOnly, auto (the scheduler paused it by itself) }: { count, title }, `title` its
   hover text naming each kind, '' with nothing. A run result not seen counts, as the task's own count of them does; a
   task the scheduler paused by itself counts once when it has none, as its warning bar marks it; a task waiting for
   approval counts too, unless it is one this window leaves alone (of another machine or a newer build), which no
   Approve here answers. */
function lookOf(tasks) {
  let results = 0, approvals = 0, paused = 0;
  for (const t of tasks) {
    results += t.unseen;
    if (t.waits && !t.readOnly) approvals++;
    if (t.auto && !t.unseen) paused++;
  }
  const count = results + approvals + paused;
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const kinds = [results ? n(results, 'run result not seen yet', 'run results not seen yet') : '', approvals ? n(approvals, 'task waiting for your approval', 'tasks waiting for your approval') : '',
    paused ? n(paused, 'task the scheduler paused', 'tasks the scheduler paused') : ''].filter(Boolean);
  return { count, title: count ? `${count} to look at: ${kinds.join(', ')}` : '' };
}
/* How many of a task's runs are not seen: the scheduler's count, else the latest runs it gave that are not. */
const unseenOf = (item, runs) => (Number.isInteger(item.unseen) && item.unseen >= 0 ? item.unseen
  : item.unseen === true ? Math.max(1, runs.filter((r) => r.seen === false).length) : runs.filter((r) => r && r.seen === false && r.outcome !== 'dispatched').length);

/* When task `item` (an entry of schedules.list) runs next, at `now`: the scheduler's next run, else its next slot with the
   task's offset, else worked out here; 0 for a task that is not active. */
function dueOf(item, now) {
  const task = item.task, state = item.state || {};
  if (String(state.status || 'active') !== 'active') return 0;
  const given = Array.isArray(item.next) && item.next[0] && Number(item.next[0].at) > 0 ? Number(item.next[0].at)
    : Number(state.nextDueAt) > 0 ? Number(state.nextDueAt) + (Number(state.offsetMs) || 0) : 0;
  return given || nextRuns(task, { from: now, count: 1 })[0] || 0;
}

/* The name of the conversation `target` sends to: `live`, the title the lists give it by its session id now, else the
   title the task keeps (the one it had when the task was made, or last renamed to), else its id. Every place that
   names a task's conversation (the view's row, the chat pages' approval card, the approval dialog, the history tab)
   names it so. */
function conversationName(target, live = '') {
  const t = target && typeof target === 'object' ? target : {};
  return String(live || '').trim() || String(t.title || '').trim() || (t.sessionId ? `Conversation ${String(t.sessionId).slice(0, 8)}` : 'No conversation');
}

/* A new conversation a command's result wakes, as its runs name it. */
const newName = (t) => `a new ${t && t.temporary === true ? 'temporary ' : ''}conversation`;

/* Where task target `target` sends, as the approval dialog, the chat pages' approval cards and the history tab say it:
   an existing conversation by its name (conversationName(), `live` the lists' title) on one line and its agent, or the
   folder and agent of the new conversation it starts each time. */
function targetText(target, live = '') {
  const t = target && typeof target === 'object' ? target : {};
  const label = require('../engines/registry').labelOf(String(t.engine || '')) || String(t.engine || '') || 'an agent';
  if (t.kind === 'new') return `A new ${t.temporary === true ? 'temporary ' : ''}conversation in ${String(t.cwd || '') || 'no folder'} each time (${label})`;
  return `"${conversationName(t, live).replace(/\s+/g, ' ')}" (${label})`;
}

/* For task `task` that starts a new conversation each time, what the approval dialog and cards say of it: `runsWith`
   its model, effort and mode, the agent's own where the task names none, and `allowed` what its new conversations may
   run without asking (src/agent-host/schedule-dispatch.js newPermissionWhy pauses the task at a run that would allow
   more). */
function newRunText(task) {
  const t = (task && task.target) || {}, st = t.settings || {}, p = (task && task.permission) || {};
  const label = require('../engines/registry').labelOf(String(t.engine || '')) || 'the agent';
  const named = [['model', st.model], ['effort', st.effort], ['mode', st.permissionMode]].filter(([, v]) => typeof v === 'string' && v.trim());
  const runsWith = !named.length ? `${label}'s own default model, effort and permission mode`
    : `${named.map(([k, v]) => `${k} ${v.trim()}`).join(', ')}${named.length < 3 ? `; ${label}'s own default for the rest` : ''}`;
  const model = !!task && !!task.createdBy && task.createdBy.kind === 'model';
  const recorded = typeof p.recorded === 'string' ? p.recorded : '';
  /* Confirmed to run every tool unasked, and held to no mode, or to one a run found that runs every tool unasked. */
  const every = p.unasked === true && (!recorded || require('../schedules/permission').wider(String(t.engine || ''), recorded, ''));
  const allowed = every ? (model ? 'Every tool' : 'Every tool, as you confirmed')
    : recorded ? `No more than ${recorded} allows; a run whose new conversation would allow more pauses the task`
      : 'Not every tool; a run whose new conversation would run every tool without asking pauses the task';
  return { runsWith, allowed };
}

/* What the approval of a task whose new conversations run every tool without asking says first, as the form's question
   about such a task says it (window.js UNASKED_TEXT). */
const UNASKED_APPROVE = 'Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches '
  + 'the network as it sees fit, as soon as the task runs. Approve it only if that is what you want.';
/* The same for a task that runs a command, whose result wakes a conversation that runs every tool without asking, or a
   new one each time that does (window.js WAKE_UNASKED_TEXT, WAKE_NEW_UNASKED_TEXT). */
const WAKE_UNASKED_APPROVE = 'The conversation it wakes runs every tool without asking: what the command prints goes to its agent, and can steer what the agent '
  + 'does with nobody watching. Approve it only if you trust that output.';
const WAKE_NEW_UNASKED_APPROVE = 'Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files '
  + 'and reaches the network as it sees fit, and what the command prints goes to it and can steer what it does. Approve it only if that is what you want.';
/* UNASKED_APPROVE for task `task` when it starts a new conversation each time that runs every tool without asking
   (permission.unasked, which the host keeps for a model's such task and the user's confirmation sets on one of theirs),
   one of the two above for a task that runs a command, else ''. The approval dialog and the chat pages' cards show it
   apart from the rest, as a warning. */
const unaskedWarning = (task) => {
  const t = task && task.target, unasked = !!task && !!task.permission && task.permission.unasked === true;
  if (!t || !unasked) return '';
  if (task.kind === 'command') return t.kind === 'new' ? WAKE_NEW_UNASKED_APPROVE : t.kind === 'conversation' ? WAKE_UNASKED_APPROVE : '';
  return t.kind === 'new' ? UNASKED_APPROVE : '';
};

/* Who asked for task `task`, as the approval dialog says it: you, or the model of the conversation that asked, named
   on one line as the lists name it (`live`) else by the title the task keeps of it, with its agent. */
function askerText(task, live = '') {
  const by = (task && task.createdBy) || {};
  if (by.kind !== 'model') return 'you';
  const k = String(by.key || ''), i = k.indexOf(':');
  const engine = i > 0 ? k.slice(0, i) : '';
  const label = require('../engines/registry').labelOf(engine) || engine || 'an agent';
  const name = (String(live || '').trim() || String(by.title || '').trim() || (i > 0 ? `Conversation ${k.slice(i + 1, i + 9)}` : 'a conversation')).replace(/\s+/g, ' ');
  const t = task.target || {};
  const self = t.kind === 'conversation' && t.key === k;
  return `the model of "${name}" (${label})${self ? ', the conversation it sends to' : ''}`;
}

/* A host key's conversation, as the view opens it: { sourceId, sessionId }, null for a key of no agent known here. */
function conversationOf(key) {
  const k = String(key || ''), i = k.indexOf(':');
  const sourceId = i > 0 ? require('../engines/registry').sourceIdOf(k.slice(0, i)) : '';
  return sourceId ? { sourceId, sessionId: k.slice(i + 1) } : null;
}

/* Run record `r` of `task` as a line of its runs shows it at `now`: { runId, when, text, tone, why, summary, catchUp,
   unseen, conversation, temporary, gone }, `conversation` the one a run of a task that starts new ones started, which
   Open Conversation opens, else null; `temporary` what became of it when it is temporary (words.js tempRunText of the
   run's `temporary`), '' else, and `gone` whether it was deleted, which leaves no conversation to open. The runs under a
   task's arrow and those of its history's tab (history.js) are drawn so alike. */
function runOf(r, task, now, title = '') {
  const o = words.outcomeOf(r);
  const at = Number(r.dispatchedAt || r.claimedAt || r.endedAt || 0);
  const fresh = !!task.target && task.target.kind === 'new';
  const gone = fresh && !!r.temporary && r.temporary.state === 'deleted';
  const c = task.kind === 'command' && r.command && typeof r.command === 'object' ? r.command : null;
  /* Of a command's run: how long it ran, its log, and what else its record says. */
  const notes = [];
  if (c && c.leftBehind) notes.push('Processes it started in the background were still running when it ended.');
  if (c && c.left) notes.push(`${String(c.left).charAt(0).toUpperCase()}${String(c.left).slice(1)}.`);
  if (c && c.logError) notes.push(`Its log could not be written: ${c.logError}`);
  if (c && c.fingerprint && c.fingerprint.changed) notes.push('The files its command uses changed since the run before.');
  if (c && r.outcome === 'skipped' && Number(c.count) > 1 && Number(r.lastSlot) > 0) notes.push(`From ${words.timeText(Number(r.slot), task.tz, now)} to ${words.timeText(Number(r.lastSlot), task.tz, now)}.`);
  return { runId: String(r.runId || ''), when: words.timeText(at, task.tz, now), text: o.text, tone: o.tone, why: o.why,
    summary: String(r.summary || '').slice(0, 300), catchUp: r.catchUp === true, unseen: r.seen === false,
    conversation: fresh && !gone ? conversationOf(r.conversationKey) : null,
    temporary: fresh ? words.tempRunText(r.temporary, now) : '', gone,
    command: !!c, took: c && r.outcome !== 'skipped' ? words.durationText(c.activeMs) : '', log: !!(c && c.log && !c.logGone), logGone: !!(c && c.logGone && r.outcome !== 'skipped'), notes,
    wake: c ? words.wakeRunText(r, { title: title || (fresh ? newName(task.target) : conversationName(task.target)), tz: task.tz, now }) : null };
}

/*
 * The view's content for `list` (the scheduler's last answer to schedules.list, or null before one came) and `ctx`:
 *   now, folders (this window's folders), machine (this machine's id, when the list does not give it), trusted,
 *   background (runInBackground on),
 *   host: { state, reason }, state one of 'ok', 'loading', 'gone', 'stopped', 'unsupported', 'failed'
 *   titleOf(target) -> { title, sourceId, sessionId } of the conversation a task sends to ('' title when not known)
 *   open: the ids of the tasks whose runs are shown
 *   folded: the keys of the groups folded in this window (groupKeyOf)
 *   platform: the system the window runs on, which says when the host is started (entryLine)
 *   entry: the system's entry as it was last made ({ state, reason, needed, consent }: autostart.js reconcile's state and
 *          reason, whether a task wants it, the user's answer), or null
 *   consent: the user's answer about that entry (true, false, or null before one), else the entry's
 *   lang: VS Code's display language as text.js langOf() gives it ('en' when not given)
 * Returns { host, background, trusted, loaded, active, unseen, attention, pausedAll, entry, closed, off, groups: [{ key, name, folder, here,
 * folded, look, rows }] }, `look` what the group's head says waits to be looked at while folded (lookOf), `entry` the line about an entry that failed ({ tone, text, act, label }) or null, `closed` the toggle button
 * ({ pressed, act, label, title }).
 * A row: { id, number (0 for none), name, revision, target: { title, sourceId, sessionId }, next: { text, zone }, freq: { text, title },
 * removal: { text, title } or null, last: { text, tone, why, ago } or null, status: { text, tone, auto }, unseen, attention, readOnly, can: { run, pause, resume, edit, remove, approve, reject, history }, off: { run, pause } (offOf), open,
 * runs: [runOf()] }.
 */
/* The setting that says how many days a one-time task stays once it has run or was missed. */
const REMOVE_SETTING = 'agentTower.chat.scheduledTasksRemoveOneTimeAfterDays';

/*
 * The line about the system's entry that starts the host while VS Code is closed, for a task that wants it: only when
 * it could not be made, with Try Again. An entry the user turned off in the system (Login Items, Task Scheduler) fails
 * with the reason word 'disabled' and is left off, so its line says it is off rather than that it could not be written.
 * A file system error the line knows (causeOf) is said in words, what is in the way and where, with the system's own
 * words as the line's hover text (`title`); any other reason is given as it is. The line's words are the same on every
 * system; `platform` is taken for the callers that pass it.
 */
function entryLine(e, platform = process.platform) {
  void platform;
  if (!e || e.needed !== true || e.state !== 'failed') return null;
  const why = String(e.reason || '');
  const said = why.includes(':') ? why.slice(why.indexOf(':') + 1).trim() : why;
  const word = (why.includes(':') ? why.slice(0, why.indexOf(':')) : why).trim();
  const detail = why.includes(':') ? said : '';
  if (word === 'disabled') return { tone: 'bad', text: `Tasks run only while VS Code is open: ${detail || 'the entry that starts the background process is turned off in the system'}.`, act: 'entryRetry', label: 'Try Again' };
  const cause = causeOf(said);
  if (cause) return { tone: 'bad', text: `Tasks run only while VS Code is open: the entry that starts the background process could not be written, because ${cause}.`, title: said, act: 'entryRetry', label: 'Try Again' };
  return { tone: 'bad', text: `Tasks run only while VS Code is open: the entry that starts the background process could not be written (${said || 'no reason given'}).`, act: 'entryRetry', label: 'Try Again' };
}
/* What a file system error of Node in `said` ("EISDIR: illegal operation on a directory, rename 'a' -> 'b'") means for
   the file it names, in words, '' for an error of another kind: the file is the one a rename goes to, else the last one
   the message quotes. A folder where the file goes is said so whatever the code: Linux and macOS give EISDIR for it, and
   Windows EPERM, which would otherwise read as a file one may not write. `isDir(file)` says whether the file is one. */
const isFolder = (file) => { try { return fs.statSync(file).isDirectory(); } catch (_) { return false; } };
function causeOf(said, isDir = isFolder) {
  const m = /^(E[A-Z]+): [^']*(?:'([^']*)'(?: -> '([^']*)')?)?/.exec(String(said || ''));
  if (!m) return '';
  const file = m[3] || m[2] || '';
  if (file && ['EISDIR', 'EPERM', 'EACCES', 'EEXIST', 'ENOTEMPTY'].includes(m[1]) && isDir(file)) return `a folder is in the way at ${file}`;
  switch (m[1]) {
    case 'EISDIR': return file ? `a folder is in the way at ${file}` : 'a folder is in the way of its file';
    case 'ENOTDIR': return file ? `a file is in the way of a folder on the path ${file}` : 'a file is in the way of a folder on its path';
    case 'EACCES': case 'EPERM': return file ? `you are not allowed to write ${file}` : 'you are not allowed to write its file';
    case 'EROFS': return file ? `${file} is on a disk that is read-only` : 'its file is on a disk that is read-only';
    case 'ENOSPC': return 'the disk is full';
    default: return '';
  }
}

/*
 * The toggle button Run While Closed in language `lang`: pressed while the user's answer (`consent`, else the entry's) is
 * yes. Pressed, a click is onlyOpen, which runs the tasks only while VS Code is open; not pressed, allowClosed, the
 * answer yes, the window's question asked the first time aside. Its hover text says how the system starts the host on
 * `platform` (any other than macOS and Windows as on Linux), and whether it is on: pressed while the entry is not working
 * (entryLine), that it is allowed but not working, as the line under the row says.
 */
function closedToggle(e, consent, platform = process.platform, lang = 'en') {
  const t = textFor(lang);
  const answer = typeof consent === 'boolean' ? consent : e && typeof e.consent === 'boolean' ? e.consent : null;
  const pressed = answer === true;
  const starts = t.closedStarts[platform] || t.closedStarts.linux;
  const state = !pressed ? t.closedOff : entryLine(e, platform) ? t.closedBroken : t.closedOn;
  return { pressed, act: pressed ? 'onlyOpen' : 'allowClosed', label: t.closedLabel, title: `${starts}${t.gap}${state}` };
}

function model(list, ctx = {}) {
  const now = Number.isFinite(ctx.now) ? ctx.now : Date.now();
  const host = ctx.host && ctx.host.state ? { state: ctx.host.state, reason: String(ctx.host.reason || '') } : { state: list ? 'ok' : 'loading', reason: '' };
  const platform = ctx.platform || process.platform;
  const lang = typeof ctx.lang === 'string' && ctx.lang ? ctx.lang : 'en';
  const out = { host, background: ctx.background !== false, trusted: ctx.trusted !== false, loaded: !!list, active: 0, unseen: 0, attention: 0, selfPaused: 0, entry: entryLine(ctx.entry, platform),
    closed: closedToggle(ctx.entry, ctx.consent, platform, lang), groups: [] };
  /* The days a one-time task stays, as the scheduler counts them. */
  const keepDays = list && Number.isInteger(list.removeOneTimeAfterDays) && list.removeOneTimeAfterDays > 0 ? list.removeOneTimeAfterDays : 3;
  const items = list && Array.isArray(list.tasks) ? list.tasks.filter((x) => x && x.task && typeof x.task.id === 'string') : [];
  /* This machine as the scheduler names it, else as this window works it out. */
  const here = (list && typeof list.machine === 'string' && list.machine) || ctx.machine || '';
  const folders = (Array.isArray(ctx.folders) ? ctx.folders : []).filter(Boolean);
  const open = ctx.open instanceof Set ? ctx.open : new Set(ctx.open || []);
  const folded = ctx.folded instanceof Set ? ctx.folded : new Set(ctx.folded || []);
  const titleOf = typeof ctx.titleOf === 'function' ? ctx.titleOf : () => ({ title: '', sourceId: '', sessionId: '' });
  const live = host.state === 'ok' && out.trusted;
  /* Whether the tasks that start a new conversation run. */
  const newOn = !!list && list.newConversations === true;
  const registry = require('../engines/registry');
  const groups = new Map();
  for (const item of items) {
    const task = item.task, state = item.state || {};
    const target = task.target || {};
    const command = task.kind === 'command' ? (task.command && typeof task.command === 'object' ? task.command : {}) : null;
    const runs = (Array.isArray(item.lastRuns) ? item.lastRuns : []).filter((r) => r && typeof r === 'object').slice(0, RUNS_SHOWN);
    /* A command's last run is read from its record, which says how the command ended. */
    const last = command && runs[0] && runs[0].outcome !== 'dispatched' ? runs[0] : state.lastRun && state.lastRun.outcome ? state.lastRun : runs[0] || null;
    const status = words.statusOf(task, state, here);
    const newer = item.readOnly === 'format-newer' || Number(task.format) > FORMAT || String(state.pausedReason || '').split(':')[0] === 'format-newer';
    const elsewhere = item.readOnly === 'machine-other' || !!(task.machine && here && task.machine !== here);
    /* Of an agent this build does not know (src/engines/registry.js), which no other agent runs in its place. */
    const unknown = item.readOnly === 'agent-unknown' || (!!target.engine && !require('../engines/registry').isEngine(target.engine));
    const readOnly = newer ? 'A newer Agent Tower made this task; update Agent Tower to change it'
      : elsewhere ? `It runs on ${task.machineLabel || 'another machine'}, which keeps its schedule`
        : unknown ? 'Its agent is not one this version of Agent Tower knows; update Agent Tower to run or change it'
          : command && !(list && list.commands === true) ? 'It runs a command, which runs only while agentTower.chat.scheduledCommands is on'
            : command && target.kind === 'new' && !newOn ? 'Its result wakes a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on'
            : command ? ''
          : target.kind === 'new' && !newOn ? 'It starts a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on'
            : target.kind && target.kind !== 'conversation' && target.kind !== 'new' ? 'It starts a new conversation each time, which this version of Agent Tower shows but does not run' : '';
    const st = String(state.status || 'active');
    const can = {
      run: live && !readOnly && (st === 'active' || (st === 'paused' && String(state.pausedReason || 'user').split(':')[0] === 'user')),
      pause: live && !readOnly && st === 'active',
      resume: live && !readOnly && st === 'paused',
      edit: live && !readOnly,
      remove: live && !newer && !elsewhere && !unknown,
      approve: live && !readOnly && st === 'pending',
      reject: live && !readOnly && st === 'pending',
      /* Reading the history changes nothing: a window that is not trusted shows it, and a task left alone here. */
      history: host.state === 'ok',
      /* A command under way can be stopped. */
      ...(command ? { stop: live && item.running === true && !newer && !elsewhere } : {}),
    };
    /* Why Run now and Pause cannot be used when only the task's state stops them (offOf), for their hover text. */
    const off = { run: offOf(st, state.pausedReason), pause: offOf(st, state.pausedReason) };
    /* The latest run of a command whose log is still there. */
    const logRun = command ? runs.find((r) => r.command && r.command.log && !r.command.logGone) : null;
    const named = titleOf(target) || {};
    /* Whether a command wakes a conversation, existing or new each time. */
    const wakes = !!command && (target.kind === 'conversation' || target.kind === 'new');
    const lastOut = last ? words.outcomeOf(last) : null;
    /* A one-time task that has run is in the colour of how its one run ended, as its list of runs draws that run: green
       only when it is done. */
    const shownStatus = st === 'done' && lastOut && ['ok', 'warn', 'bad'].includes(lastOut.tone) ? { ...status, tone: lastOut.tone } : status;
    const unseen = unseenOf(item, runs);
    const due = dueOf(item, now);
    const attention = (unseen > 0 && runs.some((r) => r.seen === false && words.unsuccessful(r))) || status.auto;
    if (st === 'active' && !readOnly) out.active++;
    out.unseen += unseen;
    if (attention) out.attention++;
    /* A task the scheduler paused by itself, counted as a folded group's head counts it (lookOf). */
    if (status.auto && !unseen) out.selfPaused++;
    /* A command waiting for approval again because its script changed, whose last run was skipped for it: its state
       names the file, so the run's reason is left to its hover on the row. */
    const reasonWord = (x) => String(x || '').split(':')[0].trim();
    const inStatus = st === 'pending' && reasonWord(state.pausedReason) === 'script-changed' && !!last && reasonWord(last.reason) === 'script-changed';
    const row = {
      id: task.id, number: Number.isSafeInteger(item.number) && item.number > 0 ? item.number : 0, name: String(task.name || '').trim() || 'Untitled task', revision: Number(task.revision) || 0,
      target: target.kind === 'new'
        ? { title: `New ${target.temporary === true ? 'temporary ' : ''}conversation in ${path.basename(String(target.cwd || '')) || String(target.cwd || '') || 'no folder'} — ${registry.labelOf(String(target.engine || '')) || String(target.engine || 'an agent')}`, sourceId: '', sessionId: '' }
        : { title: conversationName(target, named.title),
          sourceId: String(named.sourceId || ''), sessionId: String(named.sessionId || target.sessionId || '') },
      next: { text: due ? words.timeText(due, task.tz, now) : '', zone: String(task.tz || '') },
      freq: words.frequencyOf(task.schedule, task.tz, { lang, now }),
      removal: Number(item.removeAt) > 0 && !readOnly ? { text: words.removalText(Number(item.removeAt), now, lang),
        title: textFor(lang).removalTitle(words.timeText(Number(item.removeAt), task.tz, now), keepDays, REMOVE_SETTING) } : null,
      last: lastOut ? { ...lastOut, inStatus, took: command && last.command && last.outcome !== 'skipped' ? words.durationText(last.command.activeMs) : '',
        ago: agoOf(now - Number(last.endedAt || last.at || last.dispatchedAt || last.claimedAt || 0), Number(last.endedAt || last.at || last.dispatchedAt || last.claimedAt || 0)) } : null,
      command: command ? { preview: String(command.line || '').length > COMMAND_SHOWN ? `${String(command.line).slice(0, COMMAND_SHOWN - 1)}…` : String(command.line || ''),
        title: `${String(command.line || '')}\nin ${String(command.cwd || '')}`, wakes: wakes ? '' : 'wakes nobody',
        when: wakes ? words.wakeWhenText(task.wake && task.wake.when) : '' } : null,
      wake: command && wakes ? words.wakeRowText(item) : null,
      running: command && item.running === true ? { text: `Running for ${words.durationText(Math.max(60e3, now - (Number(item.runningSince) || now))).replace(/ \d+ s$/, '')}` } : null,
      log: logRun ? String(logRun.runId || '') : '',
      status: shownStatus, unseen, attention, readOnly, can, off, open: open.has(task.id), due,
      runs: runs.map((r) => runOf(r, task, now, command && target.kind === 'conversation' ? conversationName(target, named.title) : '')),
    };
    /* A group is named, and its head shows its folder, as the first of its tasks names that folder. */
    const key = groupKeyOf(task, platform);
    const shown = key ? realish(folderOf(task), platform) : '';
    if (!groups.has(key)) groups.set(key, { key, name: key ? pathsOf(platform).basename(shown) || shown : 'No folder', folder: shown, here: !!key && folders.some((f) => inside(shown, f, platform)), folded: folded.has(key), rows: [], marks: [] });
    groups.get(key).rows.push(row);
    groups.get(key).marks.push({ unseen, waits: st === 'pending', readOnly: !!readOnly, auto: status.auto === true });
  }
  for (const g of groups.values()) {
    g.rows.sort((a, b) => (!!b.due - !!a.due) || (a.due - b.due) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    for (const r of g.rows) delete r.due;
    g.look = lookOf(g.marks);
    delete g.marks;
    out.groups.push(g);
  }
  out.groups.sort((a, b) => (b.here - a.here) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  /* Whether the host runs tasks that run a command, and those that start a new conversation, for what the empty list
     says a task does. */
  out.commands = !!list && list.commands === true && Array.isArray(list.kinds) && list.kinds.includes('command');
  out.newConversations = newOn;
  /* Why the host that answers runs no task (its list's `on` false), for the line over the list (banners()): the reason
     it gives ({ blocked }), else, in a trusted window, that another window turned them off ({ switched: true }), as such
     a window writes its own settings to enabled.json each time it reaches the host (window.js). Null while they run,
     while this window's own background running is off, whose line says no task runs, and from a host that does not
     say. */
  const idle = !!list && host.state === 'ok' && list.on === false && out.background;
  const why = idle && typeof list.blocked === 'string' ? list.blocked.trim().slice(0, 300) : '';
  out.off = !idle ? null : why ? { blocked: why } : out.trusted ? { switched: true } : null;
  /* How many tasks the last Pause All paused are still paused, which Resume All resumes; null before a list, or from a
     host of a build that does not count them. */
  out.pausedAll = list && Number.isSafeInteger(list.pausedAll) && list.pausedAll >= 0 ? list.pausedAll : null;
  return out;
}

/* The tasks' icons at 16px in the colour of the text around them, drawn here; only the toggle's come from the codicon
   font (CLOSED_ICON). */
const ICON = {
  run: '<path d="M5 3.2v9.6L12.6 8z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M5 3.5h2v9H5zM9 3.5h2v9H9z" fill="currentColor" stroke="none"/>',
  resume: '<path d="M5 3.2v9.6L12.6 8z" fill="currentColor" stroke="none"/>',
  edit: '<path d="M10.8 2.7l2.5 2.5-7.6 7.6-3.1.6.6-3.1z"/><path d="M9.6 3.9l2.5 2.5"/>',
  remove: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>',
  arrow: '<path d="M6 4l4 4-4 4"/>',
  history: '<path d="M3.3 8a4.7 4.7 0 1 0 1.4-3.3"/><path d="M3 2.7v2.5h2.5"/><path d="M8 5.3V8l2 1.3"/>',
  stop: '<path d="M4.5 4.5h7v7h-7z" fill="currentColor" stroke="none"/>',
  log: '<path d="M4 2.5h5.5L12 5v8.5H4z"/><path d="M9.5 2.5V5H12"/><path d="M6 8h4M6 10.5h4"/>',
  terminal: '<path d="M2.5 3.5h11v9h-11z"/><path d="M5 6.5l2 1.5-2 1.5M8.5 10h2.5"/>',
};
const icon = (name) => `<svg viewBox="0 0 16 16" aria-hidden="true">${ICON[name]}</svg>`;
const ACTS = { run: 'Run now', pause: 'Pause', resume: 'Resume', edit: 'Edit', remove: 'Delete', history: 'Show All Runs', stop: 'Stop', log: 'Open Log' };
/* The buttons under a task that waits for approval, as words. */
const DECIDE = { approve: 'Approve…', reject: 'Reject' };

/* Why nothing can be changed or read while the host does not answer, as the view's banner says it (banners()): the user
   stopped the background conversations, no host runs, or it does not answer. */
const HOST_WHY = Object.freeze({ stopped: 'The background conversations are stopped', gone: 'The background process is not running' });
const hostWhy = (m) => HOST_WHY[m.host.state] || 'The background process does not answer';
const lockWhy = (m) => (!m.trusted ? 'Trust this workspace to change scheduled tasks'
  : m.host.state === 'ok' ? '' : `${hostWhy(m)}, so the task cannot be changed now`);
/* Why Run now or Pause cannot be used on a task whose state is `status` (schedules state.status, paused for `reason`),
   when nothing else stops it: one paused by the scheduler is resumed first, and one that ended does not run again. */
function offOf(status, reason) {
  switch (status) {
    case 'pending': return 'It waits for your approval';
    case 'paused': return String(reason || 'user').split(':')[0].trim() === 'user' ? 'It is paused' : 'Resume it first';
    case 'done': return 'It ran once and finished';
    case 'expired': return 'It expired';
    case 'missed': return 'It was missed, too late to catch up';
    case 'cancelled': return 'It was cancelled';
    default: return 'It is not active';
  }
}

/* Why the host runs no task, as the line over the list says it (model().off), HTML: the host takes Agent Tower for
   uninstalled (src/agent-host/schedules.js blocked) until a window reaches it, which this one does as it asks; a reason
   of another kind in the host's words; or another window turned the tasks off, which this one turns on again as it
   writes its settings when it reaches the host, on a reload. */
function offText(off) {
  if (off.switched) {
    return 'Another window turned them off, as <code>agentTower.chat.scheduledTasks</code> or <code>agentTower.chat.runInBackground</code> is off in it: '
      + 'turn it on there, or reload this window.';
  }
  const why = String(off.blocked || '');
  const i = why.indexOf(':');
  const word = (i < 0 ? why : why.slice(0, i)).trim();
  if (word === 'uninstalled') {
    return 'The background process takes Agent Tower for uninstalled, as no window had reached it and it finds no copy in the extensions folders it knows; it runs them once it hears from this window.';
  }
  return `The background process gives this reason: ${esc((i < 0 ? why : why.slice(i + 1)).trim() || why)}.`;
}

function banners(m) {
  const out = [];
  if (!m.background) {
    out.push('<div class="banner warn"><b>Scheduled tasks do not run.</b> Background running is off (<code>agentTower.chat.runInBackground</code>), '
      + 'and only the background process runs them. <button data-act="openBackground">Open the Setting</button></div>');
  }
  const h = m.host;
  /* The tasks read before the host went away stay shown (window.js keeps its last list), and the banner says so. */
  const list = m.loaded ? 'no task runs, and the list below is as it was last read' : 'no task runs and the list cannot be read';
  if (h.state === 'stopped') {
    out.push(`<div class="banner warn">The background conversations are stopped (Stop Background Conversations), so ${list}. `
      + 'The background process starts again when you open a conversation. <button data-act="restartHost">Restart Background Process</button></div>');
  } else if (h.state === 'gone') {
    out.push(`<div class="banner warn">The background process is not running, so ${list}. It starts when a conversation opens. `
      + '<button data-act="retry">Try Again</button></div>');
  } else if (h.state === 'unsupported') {
    out.push('<div class="banner warn">The background process runs an earlier build of Agent Tower, which has no scheduled tasks. '
      + '<button data-act="restartHost">Restart Background Process</button></div>');
  } else if (h.state === 'failed') {
    out.push(`<div class="banner bad">The scheduled tasks could not be read: ${esc(h.reason || 'no reason given')}. <button data-act="retry">Try Again</button></div>`);
  }
  if (m.off) out.push(`<div class="banner warn"><b>Scheduled tasks do not run.</b> ${offText(m.off)}</div>`);
  if (!m.trusted) out.push('<div class="banner">This workspace is not trusted, so the tasks are shown but cannot be changed from this window.</div>');
  return out.join('');
}

/* The line under the top row about an entry that failed, or ''. */
function entryBanner(m) {
  const e = m.entry;
  return e ? `<div class="banner${e.tone ? ` ${e.tone}` : ''}"${e.title ? ` title="${esc(e.title)}"` : ''}>${esc(e.text)}${e.act ? ` <button data-act="${esc(e.act)}"${m.trusted ? '' : ' disabled'}>${esc(e.label)}</button>` : ''}</div>` : '';
}

/* Run `x` (runOf()) of task `id` as a line of its runs. */
const runHtml = (x, id) => `<li class="run${x.unseen ? ' unseen' : ''}"><span class="when">${esc(x.when || '—')}</span>`
  + `<span class="what ${x.tone}">${esc(x.text)}${x.catchUp ? ' <span class="tag">caught up</span>' : ''}</span>${x.took ? `<span class="took">${esc(x.took)}</span>` : ''}${x.why ? `<span class="why">${esc(x.why)}</span>` : ''}`
  + `${x.temporary ? `${x.gone ? '<span class="temp gone">' : '<span class="temp">'}${esc(x.temporary)}</span>` : ''}`
  + `${x.conversation ? `<a href="#" class="open-run" data-run="${esc(x.runId)}" data-id="${esc(id)}" title="Open the conversation this run started">Open Conversation</a>` : ''}`
  + `${x.log ? `<a href="#" class="open-log" data-log="${esc(x.runId)}" data-id="${esc(id)}" title="Open the whole output of this run">Open Log</a>` : x.logGone ? '<span class="temp gone">The log was deleted</span>' : ''}`
  + `${x.summary ? `<div class="summary${x.command ? ' mono' : ''}">${esc(x.summary)}</div>` : ''}${x.wake ? `<div class="wake ${x.wake.tone}">${esc(x.wake.text)}</div>` : ''}`
  + `${(x.notes || []).map((n) => `<div class="note">${esc(n)}</div>`).join('')}</li>`;

const PAUSE_COMMAND = 'Pause: a command already running goes on until it ends; Stop ends it';
/* Pause All, at once with no question, as a task's Pause is; its hover text says how the tasks it paused run again. */
const PAUSE_ALL = 'Pause every active task. Resume All runs them again.';
/* Resume All's hover text: which tasks it resumes, `n` of them (model().pausedAll), and which stay paused; greyed out,
   why: none of them is still paused, or the host is of a build that keeps no count of them (no `pausedAll` in its list). */
const resumeAllTitle = (n) => `Resume ${n === 1 ? 'the task' : `the ${n} tasks`} the last Pause All paused. Tasks paused on their own rows, or by the scheduler, stay paused.`;
const RESUME_NONE = 'No task the last Pause All paused is still paused';
const RESUME_OLD = 'The background process runs an earlier build of Agent Tower, which does not keep the tasks Pause All paused';
/* Why Show All Runs cannot be used: only while no host answers, as it changes nothing. */
const historyOff = (m) => `${hostWhy(m)}, so the runs cannot be read now`;

function row(m, r) {
  const why = lockWhy(m) || r.readOnly;
  const btn = (act) => {
    const on = r.can[act];
    /* Pause leaves a command that runs now to end by itself, which its hover text says. */
    const title = on ? (act === 'pause' && r.command ? PAUSE_COMMAND : ACTS[act])
      : `${ACTS[act]}: ${(act === 'history' ? historyOff(m) : why) || (r.off && r.off[act]) || 'not for this task now'}`;
    return `<button class="icon" data-act="${act}" data-id="${esc(r.id)}" title="${esc(title)}" aria-label="${esc(title)}"${on ? '' : ' disabled'}>${icon(act)}</button>`;
  };
  const acts = [btn('run'), ...(r.can.stop ? [btn('stop')] : []), r.can.resume ? btn('resume') : btn('pause'), btn('history'),
    ...(r.command ? [r.log ? `<button class="icon" data-act="log" data-id="${esc(r.id)}" data-run="${esc(r.log)}" title="Open Log" aria-label="Open Log">${icon('log')}</button>`
      : `<button class="icon" data-act="log" data-id="${esc(r.id)}" title="Open Log: no run of it has a log" aria-label="Open Log: no run of it has a log" disabled>${icon('log')}</button>`] : []),
    btn('edit'), btn('remove')].join('');
  const unseen = r.unseen ? `<span class="new" title="${r.unseen} run result${r.unseen === 1 ? '' : 's'} not seen yet">${r.unseen > 99 ? '99+' : r.unseen}</span>` : '';
  /* The next time after the word that says it is the next one, as the Agent map's cards write it, the two on one line. */
  const next = r.next.text ? `<span class="next-at">next <span class="next" title="Next run, in ${esc(r.next.zone)}">${esc(r.next.text)}</span></span>` : '';
  /* Whom a command wakes: the conversation, which a click opens as a prompt task's does, and when. */
  const woken = r.command && r.command.when ? `${r.target.sourceId && r.target.sessionId ? `<a href="#" class="target" data-open="${esc(r.id)}" title="Go to the conversation">${esc(r.target.title)}</a>`
    : `<span class="target">${esc(r.target.title)}</span>`}<span class="when-wake">, ${esc(r.command.when)}</span>` : r.command ? `<span class="target">${esc(r.command.wakes)}</span>` : '';
  const target = r.command ? `<span class="cmd" title="${esc(r.command.title)}">${icon('terminal')}<span class="line">${esc(r.command.preview)}</span></span><span class="wakes"><span class="sep">→</span>${woken}</span>`
    : r.target.sourceId && r.target.sessionId
      ? `<a href="#" class="target" data-open="${esc(r.id)}" title="Go to the conversation">${esc(r.target.title)}</a>` : `<span class="target">${esc(r.target.title)}</span>`;
  const last = r.running ? `<span class="last busy">${esc(r.running.text)}</span>`
    : r.last ? `<span class="last ${r.last.tone}"${r.last.why ? ` title="${esc(r.last.why)}"` : ''}>${esc(r.last.text)}</span>${r.last.took ? `<span class="sep">·</span><span class="took">${esc(r.last.took)}</span>` : ''}`
    + `${r.last.why && r.last.tone !== 'ok' && !r.last.inStatus ? `<span class="why">${esc(r.last.why)}</span>` : ''}${r.last.ago ? `<span class="ago">${esc(r.last.ago)}</span>` : ''}` : '<span class="last none">Not run yet</span>';
  const status = r.status.text ? `<span class="status ${r.status.tone}">${esc(r.status.text)}</span>` : '';
  const freq = r.freq && r.freq.text ? `<div class="l2 when"><span class="freq" title="${esc(r.freq.title)}">${esc(r.freq.text)}</span></div>` : '';
  const removal = r.removal ? `<span class="sep">·</span><span class="removal" title="${esc(r.removal.title)}">${esc(r.removal.text)}</span>` : '';
  const ro = r.readOnly ? `<span class="ro">${esc(r.readOnly)}</span>` : '';
  const decide = r.can.approve || r.can.reject ? `<div class="l3 decide">${['approve', 'reject'].filter((a) => r.can[a])
    .map((a) => `<button class="${a === 'approve' ? 'primary' : ''}" data-act="${a}" data-id="${esc(r.id)}">${DECIDE[a]}</button>`).join('')}</div>` : '';
  const runs = r.open ? (r.runs.length ? `<ol class="runs">${r.runs.map((x) => runHtml(x, r.id)).join('')}</ol>` : '<p class="runs none">No runs yet.</p>') : '';
  /* The task the window asks the page to scroll to (window.js showTasks), marked until the page says it did. */
  const reveal = m.reveal && m.reveal.id === r.id && typeof m.reveal.token === 'string' ? ` data-reveal="${esc(m.reveal.token)}"` : '';
  return `<li class="task${r.attention ? ' attention' : ''}${r.unseen ? ' unseen' : ''}" data-task="${esc(r.id)}"${reveal}>`
    + `<div class="l1"><button class="twist${r.open ? ' open' : ''}" data-toggle="${esc(r.id)}" aria-expanded="${r.open}" title="${r.open ? 'Hide' : 'Show'} the latest runs">${icon('arrow')}</button>`
    + `${r.number ? `<span class="num" title="Task #${r.number}">#${r.number}</span>` : ''}<span class="name" title="${esc(r.name)}">${esc(r.name)}</span>${unseen}<span class="acts">${acts}</span></div>`
    + `<div class="l2">${target}${next ? '<span class="sep">·</span>' : ''}${next}</div>${freq}`
    + `<div class="l3">${status || last}${status && r.last ? `<span class="sep">·</span>${last}` : ''}${removal}</div>${r.wake ? `<div class="l3"><span class="wake-row ${r.wake.tone}">${esc(r.wake.text)}</span></div>` : ''}`
    + `${ro ? `<div class="l3">${ro}</div>` : ''}${decide}${runs}</li>`;
}

/* The toggle's icon, which a narrow view shows in place of its words: the codicon server-process, the background
   process that runs the tasks with no window open; not a clock, which Show All Runs' icon on each row is. Pressed, the
   codicon check comes before its words and its icon. Both are glyphs of the codicon font (CODICONS). */
const CLOSED_ICON = '<i class="codicon codicon-server-process ico" aria-hidden="true"></i>';
const CLOSED_CHECK = '<i class="codicon codicon-check mark" aria-hidden="true"></i>';

function body(m) {
  const lock = lockWhy(m);
  const c = m.closed;
  const toggle = c ? `<button class="toggle" data-act="${esc(c.act)}" aria-pressed="${c.pressed ? 'true' : 'false'}" aria-label="${esc(c.label)}" title="${esc(c.title)}"${m.trusted ? '' : ' disabled'}>`
    + `${c.pressed ? CLOSED_CHECK : ''}${CLOSED_ICON}<span class="label">${esc(c.label)}</span></button>` : '';
  const head = `<div class="top"><button class="primary" data-act="new"${m.trusted ? '' : ' disabled'} title="${esc(m.trusted ? 'New Scheduled Task' : lock)}">New Task</button>`
    + `<button data-act="pauseAll"${m.active && !lock ? '' : ' disabled'} title="${esc(lock || (m.active ? PAUSE_ALL : 'No task is active'))}">Pause All</button>`
    + `<button data-act="resumeAll"${m.pausedAll > 0 && !lock ? '' : ' disabled'} title="${esc(lock || (m.pausedAll > 0 ? resumeAllTitle(m.pausedAll) : m.pausedAll === 0 ? RESUME_NONE : RESUME_OLD))}">Resume All</button>${toggle}</div>`
    + entryBanner(m);
  if (!m.loaded) {
    const wait = m.host.state === 'loading' ? '<p class="empty">Reading the scheduled tasks…</p>' : '';
    return head + banners(m) + wait;
  }
  if (!m.groups.length) {
    /* What a task can do here, and that tasks run while VS Code is closed only while Run While Closed is on and its
       entry works, as the button next to it says. */
    const kinds = ['sends a prompt to one of your conversations', ...(m.newConversations ? ['starts a new conversation with it'] : []), ...(m.commands ? ['runs a command'] : [])];
    const does = kinds.length > 2 ? `${kinds.slice(0, -1).join(', ')}, or ${kinds[kinds.length - 1]}` : kinds.join(' or ');
    const closed = m.closed && m.closed.pressed && !m.entry ? ' Tasks run also while no VS Code window is open.' : '';
    return `${head}${banners(m)}<p class="empty">No scheduled tasks yet. At the times you choose, a task ${does}.${closed}</p>`;
  }
  /* A group's head is one button, its arrow before the folder's name. Folded, it says how many tasks the group has and
     how many things in it wait to be looked at, and no task is drawn under it; open, it has the group's count as
     before. Its accessible name says the same in words. */
  const group = (g) => {
    const n = g.rows.length, tasks = `${n} task${n === 1 ? '' : 's'}`;
    const look = g.folded && g.look && g.look.count ? g.look : null;
    const count = g.folded ? `<span class="count">${tasks}</span>${look ? `<span class="new" title="${esc(look.title)}">${look.count > 99 ? '99+' : look.count}</span>` : ''}`
      : `<span class="count">${n}</span>`;
    const said = `${g.name}${g.here ? ', this window' : ''}: ${tasks}${look ? `, ${look.count} to look at` : ''}`;
    return `<div class="group${g.folded ? ' folded' : ''}"><button class="ghead" data-fold="${esc(g.key)}" aria-expanded="${!g.folded}" aria-label="${esc(said)}" `
      + `title="${esc(g.folder || 'Tasks whose conversation has no folder')}">${icon('arrow')}<span class="gname">${esc(g.name)}</span>`
      + `${g.here ? '<span class="here">this window</span>' : ''}${count}</button>${g.folded ? '' : `<ul>${g.rows.map((r) => row(m, r)).join('')}</ul>`}</div>`;
  };
  return head + banners(m) + m.groups.map(group).join('');
}

/* VS Code's look: its fonts and colours, its secondary and primary buttons, icon buttons as a view's toolbar draws them,
   the badge colours for a count. The buttons have the border VS Code draws round its own, with the padding a pixel
   smaller for it: Dark Modern gives a secondary button no background of its own, only that border, and a high-contrast
   theme marks a button only with its contrast border. A task's buttons show while the pointer is over it or it has the
   focus, as a tree row's actions do; a narrow view keeps them on the name's line, which gives way first. The toggle
   button is drawn as VS Code draws a toggle that is on (its input option colours) while pressed, with its check mark; in
   a view narrower than the top row needs with its words, about 32 times the font size, it shows its icon alone, and its
   hover text and accessible name stay. Its icons are the codicon font's, whose style sheet the page loads (shell()) before
   this one, which hides the icon in a wide view. A group's head is a button drawn as the Conversations list draws a section's head: no button
   colours of its own, the list's hover colour under the pointer, the focus outline inside its edge, and the arrow at
   12px, turned down while the group is open; the folder's name gives way first in a narrow view. A disabled control
   with hover text takes no pointer events, so that the page's hover text (shell()) finds it by its box under the
   pointer: a browser may send a disabled control's mouse events nowhere. */
const STYLE = `body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);padding:4px 8px 8px;container-type:inline-size}
p{margin:.3em 0}ul,ol{list-style:none;margin:0;padding:0}code{font-family:var(--vscode-editor-font-family);font-size:.92em}
button{font:inherit;color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground);border:1px solid var(--vscode-button-secondaryBorder,var(--vscode-button-border,transparent));padding:1px 7px;cursor:pointer;border-radius:2px}
button:hover{background:var(--vscode-button-secondaryHoverBackground)}button:disabled{opacity:.5;cursor:default}
button:focus-visible,a:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:1px}
button.primary{color:var(--vscode-button-foreground);background:var(--vscode-button-background);border-color:var(--vscode-button-border,transparent)}button.primary:hover{background:var(--vscode-button-hoverBackground)}
.top{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px}
button.toggle{display:inline-flex;align-items:center;gap:4px;margin-left:auto;white-space:nowrap}
button.toggle .ico{display:none}
.toggle[aria-pressed="true"]{color:var(--vscode-inputOption-activeForeground,var(--vscode-button-secondaryForeground));background:var(--vscode-inputOption-activeBackground,var(--vscode-button-secondaryBackground));border-color:var(--vscode-inputOption-activeBorder,var(--vscode-focusBorder))}
@container (max-width: 32em){button.toggle .label{display:none}button.toggle .ico{display:inline-block}}
.banner{margin:0 0 8px;padding:6px 8px;border-radius:2px;border:1px solid var(--vscode-widget-border,transparent);background:var(--vscode-editorWidget-background);overflow-wrap:anywhere}
.banner.warn{background:var(--vscode-inputValidation-warningBackground,var(--vscode-editorWidget-background));border-color:var(--vscode-inputValidation-warningBorder,var(--vscode-editorWarning-foreground,#cca700))}
.banner.bad{background:var(--vscode-inputValidation-errorBackground,var(--vscode-editorWidget-background));border-color:var(--vscode-inputValidation-errorBorder,var(--vscode-errorForeground,#f14c4c))}
.banner button{margin-left:6px}
.group{margin-bottom:8px}.group.folded{margin-bottom:2px}
button.ghead{display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;margin:0;padding:2px 4px 2px 2px;border:none;border-radius:0;background:transparent;color:inherit;font-weight:600;font-size:.92em;text-align:left;cursor:pointer}
button.ghead:hover{background:var(--vscode-list-hoverBackground)}button.ghead:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.ghead svg{flex:0 0 auto;width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linejoin:round;stroke-linecap:round;opacity:.85;transition:transform .1s}.ghead[aria-expanded="true"] svg{transform:rotate(90deg)}
.ghead .gname{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.85}.ghead .here{flex:0 0 auto;white-space:nowrap;font-weight:normal;opacity:.6;font-size:.92em}
.ghead .count{flex:0 0 auto;margin-left:auto;white-space:nowrap;font-weight:normal;opacity:.5}.ghead .new{font-weight:normal}
.task{padding:3px 0 4px 2px;border-left:2px solid transparent}.task.attention{border-left-color:var(--vscode-editorWarning-foreground,#cca700)}
.task:hover,.task:focus-within{background:var(--vscode-list-hoverBackground)}
.l1{display:flex;align-items:center;gap:4px;min-width:0}.l2,.l3{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;padding-left:22px;min-width:0;font-size:.92em}
.l2{opacity:.9}.l3{opacity:.85}
.num{flex:0 0 auto;opacity:.7;font-variant-numeric:tabular-nums;white-space:nowrap}
.name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.new{flex:0 0 auto;min-width:16px;box-sizing:border-box;padding:0 5px;border-radius:9px;font-size:.8em;line-height:16px;text-align:center;
color:var(--vscode-badge-foreground);background:var(--vscode-badge-background)}
.acts{flex:0 0 auto;display:inline-flex;gap:1px;visibility:hidden}.task:hover .acts,.task:focus-within .acts{visibility:visible}
button.icon{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:none;background:transparent;color:var(--vscode-icon-foreground,var(--vscode-foreground))}
button.icon:hover{background:var(--vscode-toolbar-hoverBackground)}button.icon:disabled:hover{background:transparent}
button.icon svg,button.twist svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linejoin:round;stroke-linecap:round}
button.twist{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;border:none;background:transparent;color:var(--vscode-icon-foreground,var(--vscode-foreground))}
button.twist svg{transition:transform .1s}button.twist.open svg{transform:rotate(90deg)}
.target{color:var(--vscode-textLink-foreground);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
a.target:hover{text-decoration:underline}span.target{color:inherit}
.sep{opacity:.5}.next,.next-at{white-space:nowrap}.freq{overflow-wrap:anywhere}.removal{opacity:.85}.ago{opacity:.7;white-space:nowrap}.why{opacity:.85;overflow-wrap:anywhere}.ro{opacity:.75;font-style:italic}
.ok{color:var(--vscode-testing-iconPassed,var(--vscode-charts-green,#89d185))}.busy{color:var(--vscode-charts-blue,#3794ff)}
.warn{color:var(--vscode-editorWarning-foreground,#cca700)}.bad{color:var(--vscode-errorForeground,#f14c4c)}.none{opacity:.7}
.banner.warn,.banner.bad{color:var(--vscode-foreground)}
.status{font-weight:600}
.runs{margin:4px 0 2px 22px;padding-left:8px;border-left:1px solid var(--vscode-tree-indentGuidesStroke,var(--vscode-widget-border,#585858))}
.runs.none{opacity:.7;font-size:.92em}
.run{display:flex;flex-wrap:wrap;gap:0 6px;padding:2px 0;font-size:.92em}.run .when{opacity:.8;white-space:nowrap}.run .what{font-weight:600}
.run.unseen .when::before{content:'';display:inline-block;width:6px;height:6px;margin-right:4px;border-radius:50%;vertical-align:.1em;background:var(--vscode-badge-background)}
.run .summary{flex-basis:100%;opacity:.85;white-space:pre-wrap;overflow-wrap:anywhere}
.run .summary.mono,.cmd .line{font-family:var(--vscode-editor-font-family);font-size:.95em}.run .note{flex-basis:100%;opacity:.75;font-style:italic}.took{opacity:.8;white-space:nowrap}
.cmd{display:inline-flex;align-items:center;gap:3px;min-width:0;max-width:100%}.wakes{white-space:nowrap;display:inline-flex;align-items:baseline;gap:0 6px;min-width:0;max-width:100%}.cmd .line{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wakes .target{min-width:0}.when-wake{white-space:nowrap;margin-left:-6px}.run .wake{flex-basis:100%;overflow-wrap:anywhere}.wake-row{overflow-wrap:anywhere}
.cmd svg{flex:0 0 auto;width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.2;stroke-linejoin:round;stroke-linecap:round;opacity:.8}
.open-log{color:var(--vscode-textLink-foreground);text-decoration:none;white-space:nowrap}.open-log:hover{text-decoration:underline}
.open-run{color:var(--vscode-textLink-foreground);text-decoration:none;white-space:nowrap}.open-run:hover{text-decoration:underline}
.run .temp{opacity:.85}.run .temp.gone{font-style:italic}
.tag{font-weight:normal;font-size:.85em;opacity:.8;border:1px solid currentColor;border-radius:2px;padding:0 3px;margin-left:2px}
.empty{opacity:.75}
.decide{gap:6px;margin-top:3px}.decide button{font-size:.92em;padding:0 7px}
[data-tip]:disabled{pointer-events:none}`;

/* The page kit the chat page runs (chat/media/kit.js), whose labels() draws the hover text in the page, as the
   Supervisor panel draws its own (src/supervisors/view.js). */
let kit = null;
const kitScript = () => {
  if (kit === null) {
    try { kit = fs.readFileSync(path.join(__dirname, '..', '..', 'chat', 'media', 'kit.js'), 'utf8').replace(/<\/script/gi, '<\\/script'); } catch (_) { kit = ''; }
  }
  return kit;
};
/* How long the pointer rests on a control before its hover text shows, as on the Conversations list's buttons. */
const TIP_MS = 400;

/* `icons` the page's address of the codicons' style sheet (CODICONS), '' for none. */
function shell(content, nonce, cspSource, icons = '') {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; font-src ${cspSource}; script-src 'nonce-${nonce}';">
${icons ? `<link rel="stylesheet" href="${esc(icons)}">` : ''}<style>${STYLE}</style></head><body><div id="body">${content}</div>
<script nonce="${nonce}">${kitScript()}</script>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
/* Hover text drawn by the page in VS Code's hover colours, since a webview does not show a native title in every VS
   Code. Each title in a body is moved to data-tip as the body is drawn, so that the browser raises no tooltip of its
   own over the page's, and it names the element where nothing else does, or else describes it. The text shows once
   the pointer has rested TIP_MS on the element, at once when it comes from another one that showed its text, and goes
   when the pointer leaves, presses, or the page scrolls or loses the focus; after a press none shows on that element
   until the pointer is on another. A disabled control gets no pointer events (STYLE), so the one under the pointer is
   found by its box. A body drawn while the text shows puts it on the element now under the pointer. */
const tips = typeof agentTowerKit === 'object' && agentTowerKit ? agentTowerKit.labels({ mark: ['data-st-tip', '1'],
  css: 'z-index:10;padding:4px 8px;border-radius:4px;font-size:.92em;'
    + 'background:var(--vscode-editorHoverWidget-background, var(--vscode-editorWidget-background, #252526));'
    + 'border:1px solid var(--vscode-editorHoverWidget-border, var(--vscode-widget-border, #454545));'
    + 'color:var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground, #ccc));' }) : { show() {}, hide() {} };
const untitle = () => {
  for (const n of document.querySelectorAll('#body [title]')) {
    const said = n.getAttribute('title');
    n.removeAttribute('title');
    if (!said) continue;
    n.setAttribute('data-tip', said);
    const name = n.getAttribute('aria-label');
    if (!name && !n.textContent.trim()) n.setAttribute('aria-label', said);
    else if (name !== said && n.textContent.trim() !== said) n.setAttribute('aria-description', said);
  }
};
let tipX = -1, tipY = -1, tipOn = null, tipShown = false, tipTimer = 0, tipQuiet = null;
const inBox = (n, x, y) => { const b = n.getBoundingClientRect(); return x >= b.left && x < b.right && y >= b.top && y < b.bottom; };
const tipAt = (x, y, t) => {
  const n = t && t.closest ? t.closest('[data-tip]') : null;
  if (n || !t || !t.querySelectorAll) return n;
  for (const d of t.querySelectorAll('[data-tip]:disabled')) if (inBox(d, x, y)) return d;
  return null;
};
const tipHide = () => { if (tipTimer) { clearTimeout(tipTimer); tipTimer = 0; } tipOn = null; tipShown = false; tips.hide(); };
const tipShow = () => { tipTimer = 0; if (!tipOn || !tipOn.isConnected) return; tips.show(tipOn, tipOn.getAttribute('data-tip')); tipShown = true; };
const tipTo = (n) => {
  if (n === tipOn) return;
  const was = tipShown;
  tipHide();
  if (!n || n === tipQuiet) return;
  tipQuiet = null;
  tipOn = n;
  if (was) tipShow(); else tipTimer = setTimeout(tipShow, ${TIP_MS});
};
document.addEventListener('mousemove', (e) => { tipX = e.clientX; tipY = e.clientY; tipTo(tipAt(tipX, tipY, e.target)); });
document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) { tipX = -1; tipY = -1; tipQuiet = null; tipHide(); } });
document.addEventListener('pointerdown', () => { tipQuiet = tipOn || tipAt(tipX, tipY, document.elementFromPoint(tipX, tipY)); tipHide(); }, true);
document.addEventListener('scroll', tipHide, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') tipHide(); });
window.addEventListener('blur', tipHide);
const retip = () => {
  if (!tipOn) return;
  const was = tipShown, n = tipX < 0 ? null : tipAt(tipX, tipY, document.elementFromPoint(tipX, tipY));
  if (!was) { if (n) tipOn = n; else tipHide(); return; }
  tipHide();
  if (n) { tipOn = n; tipShow(); }
};
untitle();
/* The button or link that has the focus is found again in a new body by what it is for, and given the focus back, so
   that a body drawn while one goes through it with the keyboard does not send the focus to the page. */
const FOCUS_KEYS = [['data-fold'], ['data-toggle'], ['data-open'], ['data-run', 'data-id'], ['data-log', 'data-id'], ['data-act', 'data-id']];
const focusOf = () => { const a = document.activeElement, b = document.getElementById('body'); if (!a || !b || a === b || !b.contains(a)) return null; for (const ks of FOCUS_KEYS) if (a.hasAttribute(ks[0])) return [a.tagName.toLowerCase(), ks, ks.map((k) => a.getAttribute(k))]; return null; };
const refocus = (f) => { if (!f) return; for (const n of document.getElementById('body').querySelectorAll(f[0] + '[' + f[1][0] + ']')) if (f[1].every((k, i) => n.getAttribute(k) === f[2][i])) { n.focus({ preventScroll: true }); return; } };
/* A task the window marked to be scrolled to (data-reveal) is brought into view once for each mark, and the window is
   told, so that it stops marking it. */
let revealed = '';
const toReveal = () => {
  const el = document.querySelector('#body [data-reveal]');
  if (!el || el.dataset.reveal === revealed) return;
  revealed = el.dataset.reveal;
  el.scrollIntoView({ block: 'center' });
  vscode.postMessage({ type: 'revealed', token: revealed });
};
const apply = (html) => { const f = focusOf(); document.getElementById('body').innerHTML = html; untitle(); refocus(f); toReveal(); retip(); };
toReveal();
/* A body that arrives while a press on it is under way waits until the press ends, as a button or link replaced
   between its press and its release gets no click; it is drawn after the click, the last one to arrive. */
let held = null, pressing = false;
const release = () => { if (held !== null && !pressing) { const h = held; held = null; apply(h); } };
window.addEventListener('message', (e) => { if (e.data && e.data.type === 'body') { if (pressing) held = e.data.html; else apply(e.data.html); } });
document.addEventListener('pointerdown', (e) => { if (e.target && e.target.closest && e.target.closest('#body')) pressing = true; }, true);
const unpress = () => { if (!pressing) return; pressing = false; setTimeout(release, 0); };
document.addEventListener('pointerup', unpress, true);
document.addEventListener('pointercancel', unpress, true);
window.addEventListener('blur', unpress);
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-open]');
  if (a) { e.preventDefault(); vscode.postMessage({ type: 'open', id: a.dataset.open }); return; }
  const o = e.target.closest('a[data-run]');
  if (o) { e.preventDefault(); vscode.postMessage({ type: 'openRun', id: o.dataset.id, runId: o.dataset.run }); return; }
  const g = e.target.closest('a[data-log]');
  if (g) { e.preventDefault(); vscode.postMessage({ type: 'openLog', id: g.dataset.id, runId: g.dataset.log }); return; }
  const t = e.target.closest('button');
  if (!t || t.disabled) return;
  if (t.dataset.toggle) vscode.postMessage({ type: 'toggle', id: t.dataset.toggle });
  else if ('fold' in t.dataset) vscode.postMessage({ type: 'fold', key: t.dataset.fold });
  else if (t.dataset.act === 'log') vscode.postMessage({ type: 'openLog', id: t.dataset.id || '', runId: t.dataset.run || '' });
  else if (t.dataset.act) vscode.postMessage({ type: 'act', act: t.dataset.act, id: t.dataset.id || '' });
});
</script></body></html>`;
}

/* deps: vscode, model() (the current model()), onMessage(msg) (what the page asks), say(line). Returns { paint,
   visible(), onDidShow(fn), badge(n, tooltip), dispose }. */
function create({ vscode, model: current, onMessage, say = () => {} }) {
  let view = null, shown = null, badge = null;
  const iconsOf = (webview) => { try { return typeof webview.asWebviewUri === 'function' ? String(pageUri(webview, vscode.Uri.file(path.join(CODICONS, 'codicon.css')))) : ''; } catch (_) { return ''; } };
  const showListeners = new Set();
  const paint = () => {
    if (!view || !view.visible) return;
    let html = '';
    try { html = body(current()); } catch (e) { say(`scheduled tasks view: ${(e && e.message) || e}`); return; }
    if (shown === null) {
      view.webview.html = shell(html, crypto.randomBytes(16).toString('hex'), view.webview.cspSource, iconsOf(view.webview));
      shown = html;
    } else if (html !== shown) {
      shown = html;
      view.webview.postMessage({ type: 'body', html });
    }
  };
  const setBadge = () => { if (view) { try { view.badge = badge; } catch (_) { /* an editor without badges */ } } };
  const provider = {
    resolveWebviewView(v) {
      view = v;
      shown = null;
      /* The page reads no file but the codicons' style sheet and font. */
      v.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.file(CODICONS)] };
      v.webview.onDidReceiveMessage((msg) => { Promise.resolve().then(() => onMessage(msg)).catch((e) => say(`scheduled tasks view: ${(e && e.message) || e}`)); });
      v.onDidChangeVisibility(() => { shown = null; paint(); if (v.visible) for (const fn of [...showListeners]) fn(); });
      v.onDidDispose(() => { view = null; });
      setBadge();
      paint();
      for (const fn of [...showListeners]) fn();
    },
  };
  let reg = null;
  try { reg = vscode.window.registerWebviewViewProvider(VIEW, provider, { webviewOptions: { retainContextWhenHidden: false } }); } catch (e) { say(`scheduled tasks view: ${(e && e.message) || e}`); }
  return {
    paint,
    visible: () => !!view && view.visible === true,
    onDidShow(fn) { showListeners.add(fn); return { dispose: () => showListeners.delete(fn) }; },
    badge(n, tooltip) { badge = n > 0 ? { value: n, tooltip } : undefined; setBadge(); },
    dispose() { if (reg) reg.dispose(); view = null; showListeners.clear(); },
  };
}

module.exports = { CODICONS, PAUSE_COMMAND, offOf, TIP_MS, entryLine, closedToggle, create, model, body, shell, groupKeyOf, lookOf, agoOf, dueOf, lockWhy, runOf, runHtml, conversationName, targetText, newRunText, askerText, unaskedWarning, UNASKED_APPROVE, WAKE_UNASKED_APPROVE, WAKE_NEW_UNASKED_APPROVE, esc, VIEW, RUNS_SHOWN, COMMAND_SHOWN, STYLE, REMOVE_SETTING };
