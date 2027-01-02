// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled tasks in this window, while agentTower.chat.scheduledTasks is on: the Scheduled tasks view (view.js),
 * the form that makes and changes a task (form.js), the commands New Scheduled Task, Show Scheduled Tasks and Pause
 * All Scheduled Tasks, the view's Resume All (resumeAll), and the notification about what ran while nobody looked
 * (summary.js). Only the conversation
 * host's scheduler keeps the tasks; this window reads and changes them through its requests (client.js) on a link to
 * the host of its own, made while the setting is on (remote.js connectWindow, which never starts a host: a host runs
 * while a conversation does).
 *
 * The setting's value, with agentTower.chat.runInBackground's, agentTower.chat.scheduledNewConversations's (on unless
 * set off), agentTower.temporaryConversations.deleteAfterMinutes's and agentTower.chat.scheduledTasksRemoveOneTimeAfterDays's
 * (REMOVE_SETTING: the days a one-time task stays once it has run or was missed, after which the host's scheduler
 * removes it), goes to <base>/schedules/enabled.json (enabled.js), which the host reads, each time one changes and each
 * time this window reaches a host. A trusted window writes it; in Restricted Mode the window only reads. The view and the
 * chat pages are given VS Code's display language (text.js), which the words that follow it are written in.
 *
 * A task that starts a new conversation each time (NEW_SETTING on): the form offers the folders of this window and the
 * ones this machine's windows recorded as trusted (src/agent-host/trust.js trustedFolders), and asks the host what each
 * agent offers (schedules.newChoices). Where its conversations would run every tool without asking, the form, and
 * Resume of such a task the scheduler paused for a wider mode, first ask the user in a modal dialog that says what that
 * means with nobody watching (UNASKED_TEXT). A run's Open Conversation opens the conversation it started, in the view
 * and in the history tab, unless it was a temporary one since deleted, which a notice says (openRun). Deleting such
 * a task says that its conversations are archived once none of them runs; for one whose conversations are temporary,
 * that they are deleted, at once or once a turn still running ends (TEMP_DELETE_TEXT).
 *
 * A task that waits for the user's approval (one a model asked for, or changed) is approved or rejected from its buttons
 * in the view, after a modal dialog that shows the whole of what the task does: where it sends (the conversation by its
 * title and agent, or the folder and agent of the new conversation it starts each time, with what those run with and
 * may run without asking), its times and zone, when it ends, the conversation that asked for it, and its prompt in
 * full. The answer goes with the revision the dialog
 * showed, so a task that changed meanwhile is not approved: the window says so and reads the list again.
 *
 * Such a wait is told to the user once on this machine, in the window that has the focus, as soon as that window reads a
 * list that has it (tellApprovals): a task a model asked for, a new revision of a task that waits again, and a model's
 * command whose files changed since its approval (approval.again, its wait told apart by approval.askedAt, which the
 * host's scheduler gives it). One notification says what waits, with Show Task (Show Tasks for several), which opens
 * the view on them as the summary's button does, and asks the view to scroll to the first (the model's `reveal`, until
 * the page says it did). What was told is kept with what the summary told (summary.js remember), under a key of the task,
 * its revision and that wait (waitKeyOf), so that no window tells it again. A window without the focus leaves it, and
 * reads the list once it gets the focus, to tell then what no window has told since. A wait whose conversation (the one
 * that asked or the one it sends to) the focused window shows in front, where its card is, is kept as told without a
 * notification. A window that is not trusted, where nothing is approved, tells nothing. approvals.count() is how many
 * tasks of the latest list wait so, which the view's badge adds to its count and the activity bar's count takes in
 * (src/views.js), and approvals.onDidChange(fn) fires once that number changed.
 *
 * The list is read again when the host says a task changed (schedules.changed), when this window reaches a host, after
 * each change made here, and every POLL_MS while the view is shown. The runs of a task whose arrow is open are marked
 * seen once the view has shown them, which it does not while the task's group is folded.
 *
 * Which of the view's groups are folded is this window's own, as the Conversations list keeps its sections' folds for
 * each window: a folder is "this window" in one window and another project in the next, and folding the others away
 * in one leaves them open in theirs. The window keeps them by folder (view.js groupKeyOf) in its workspace state
 * (FOLDED_KEY), which outlasts a reload, so that the first drawing after one has them folded; every group starts open.
 * A group whose folder has no task left in a list the host gave loses its fold, so that a task made there later shows.
 * Show Runs of a notice and the summary's button open the group of each task they show. A task's Show All Runs opens the tab of its whole history (history.js), in a
 * window that is not trusted too, which hears the same schedules.changed and closes when the link does.
 *
 * A task's conversation is named by its session id as this window's lists name it now, else by the title the task
 * keeps (nameOf, view.js conversationName), in the view, the chat pages, the approval dialog, the history tabs and the
 * form. Each time the session list changes (deps.onRowsChange: a rename from any of its places, or one made outside VS
 * Code that a listing finds), what names a task's conversation is drawn again at once where a name changed, and a
 * trusted window has the host keep the new name as the task's title (schedules.retitle, no new revision), once for
 * each new name; it does the same for a kept title it finds out of date when it reads the list, such as one renamed
 * while no window was open. The task itself is named by its number and its name (words.js labelOf: #3 "Morning
 * triage") in the dialogs that ask about it (Delete, Resume, Approve, Reject) and the notices that say it was not done.
 *
 * A task that runs a command (agentTower.chat.scheduledCommands, CMD_SETTING, on unless set off, which goes to
 * enabled.json as `commands`; the form offers the kind while the host's list says it has such tasks, schedules.list
 * kinds): Stop on its row stops the run under way (schedules.stopRun), and Open Log on a run, in the view and in the
 * history tab, opens the file that run's output went to (openLog), or says it was deleted. Delete says that its runs and
 * their logs go, and that a command running now is stopped. When such a task fails, or has not run three times in a
 * row, and wakes no conversation, the host asks a window to say so (the window action `notice`, which this window takes
 * on its link while scheduled tasks are on): a warning with Show Runs, which opens the task in the view, and Open Log.
 *
 * A model's delete of a task its conversation did not make leaves the task paused, and the host asks one window to ask
 * the user (the window action scheduleAsk on this window's link, src/agent-host/schedules.js): a trusted window with the
 * setting on shows one notification at once, naming the conversation that asked as nameOf does and the task by its
 * number and name, and saying what Delete and Keep do (askText). Delete removes the task as the view's Delete does, with
 * no dialog after it: the notification is the question. Keep has the host put it back as it was (schedules.keep). A
 * notification closed without a pick leaves the task paused, for the view's Resume or Delete.
 *
 * The system's entry that starts the host while VS Code is closed (src/agent-host/autostart.js reconcile): the first
 * time the list has a task that runs with VS Code closed and the user has not answered, the window asks once whether
 * Agent Tower may write it (ASK_TEXTS: crontab lines on Linux, a LaunchAgent on macOS, a scheduled task on Windows, the
 * last two saying that tasks then run only once the user has logged in); the answer is kept in the editor's global state (CONSENT_KEY) and in
 * enabled.json, which the host keeps the entry by. A task is made either way. The view's toggle button Run While Closed
 * shows the answer, pressed for yes, and a click on it gives the other one (onlyOpen, allowClosed). Each time this window reaches a host or writes
 * enabled.json, and after an answer, it makes the entry be as the list and the answer want it, naming the extensions
 * folder it runs from (extensionDirs) for the launcher's check that Agent Tower is still installed, and asks the host
 * to do the same (schedules.entry); the view shows the result. The summary also tells what the launcher could not do
 * while nobody looked (summary.js launcherNews, from run/<host>/launcher.log).
 *
 * This window's chat pages show the tasks that send their prompt to their conversation, in their agent map and, for a
 * task a model made or changed, in a card over the message box (`page`, which src/host.js hands them as
 * scheduledTasks; page.js shapes what they show). page.of(key) is what the page of the conversation with key `key`
 * (`<engine>:<session id>`) shows; page.act(id, action, revision) does one of a task's buttons, those of the view
 * (run, pause, resume, edit, remove) as the view does them and Approve or Reject (approve, reject) for the revision the
 * card showed, resolving to whether it was done; page.schedule(key) opens the form for a new task with that
 * conversation chosen; page.targets() is alarms.keys() below, for the chat tabs' titles; page.onDidChange(fn) fires
 * each time the view is drawn again, which follows every reading of the list, and when the setting changes.
 *
 * The conversations a task will send to, which have the alarm clock before their titles and which the session list's
 * filter Scheduled keeps (alarms.js targetsOf decides, from the latest list and the two settings): alarms.keys() names
 * them as `<engine>:<session id>`, alarms.has(sourceId, sessionId) says it of a session list row, and
 * alarms.onDidChange(fn) fires once they changed. They are worked out each time the view is drawn, so they follow a
 * task made, paused, resumed, deleted or run now here or anywhere else (the host's schedules.changed), and the settings
 * turned off or on, at once.
 *
 * deps: vscode, context (its globalState keeps what the summary told, its workspaceState the folded groups), say(line), trusted(), folders() (this window's
 * folders), rows() (the session list's rows), others() (the core's allConversations()), onRowsChange(fn) (the session
 * list's onDidChange: { dispose }), isTemporary(sourceId, sessionId), front() -> { sourceId, sessionId }, focused() (whether
 * this window has the focus; VS Code's window state when not given), shownInFront(sourceId, sessionId) (whether this
 * window shows that conversation in front, as its source says), readerZone() ('' when not known), newAgent() (the source id of the
 * New bar's agent, which a new conversation's agent falls back to while agentTower.sessions.newConversationAgents
 * leaves none on that is installed), lookForAgents() (the chat pages' look for the agents' programs, src/host.js, done
 * before a form opens), missingAgents() (the engines whose program the session list's sources say is not installed);
 * test seams: link(options) (in place of a
 * connectWindow link, given the window actions it takes as options.actions), stopped() (whether the user stopped the background conversations, stopped.js), base (for
 * enabled.json and launcher.log), now(), pollMs, machine (this machine's id), autostart ({ reconcile, backend? } in place
 * of autostart.js), platform.
 */
const path = require('path');
const viewPart = require('./view');
const formPart = require('./form');
const summary = require('./summary');
const enabledFile = require('./enabled');
const { createClient } = require('./client');
const { machineId } = require('./from-core');
const crypto = require('crypto');
const pagePart = require('./page');
const approvalPart = require('./approval');
const { langOf } = require('./text');
const historyPart = require('./history');
const noticeTime = require('../notice-time');
const longDialog = require('../long-dialog');
const { withoutMarks } = require('../title-marks');
const { targetsOf, byCommandOf, COMMAND_WORDS } = require('./alarms');

const SETTING = 'agentTower.chat.scheduledTasks';
/* Whether a task may start a new conversation each time; used only while SETTING is on. */
const NEW_SETTING = 'agentTower.chat.scheduledNewConversations';
/* Whether a task may run a command; used only while SETTING is on. */
const CMD_SETTING = 'agentTower.chat.scheduledCommands';
/* What Delete says of a task that runs a command, and what it adds while that command runs. */
const COMMAND_DELETE_TEXT = 'It stops running. Its runs and their logs are deleted.';
const COMMAND_RUNNING_TEXT = 'Its command is running now; deleting the task stops it.';
const SHOW_RUNS = 'Show Runs';
const OPEN_LOG = 'Open Log';
/* How long a temporary conversation is kept once closed, which the host keeps a temporary task's conversation once its
   turn has ended. */
const TEMP_SETTING = 'agentTower.temporaryConversations.deleteAfterMinutes';
/* What Delete says of a task whose new conversations are temporary (src/agent-host/schedule-temps.js taskDeleted). */
/* What becomes of the conversations a task started, once it is deleted: temporary ones, and the others. */
const TEMP_GONE_TEXT = 'Its temporary conversations are deleted now, except one still in its turn, which is deleted when that turn ends. '
  + 'One you opened from a run is deleted after you close it, like any other temporary conversation, unless you keep it.';
const ARCHIVED_TEXT = 'Each conversation it started is archived once nothing is running in it. You can find them under Archived in the Conversations list.';
const TEMP_DELETE_TEXT = `It stops running. ${TEMP_GONE_TEXT}`;
/* The days a one-time task stays once it has run or was missed; 0 keeps them. */
const REMOVE_SETTING = viewPart.REMOVE_SETTING;
const REMOVE_DAYS = 3;
/* What the user confirms for a task whose new conversations run every tool without asking. */
const UNASKED_TEXT = 'Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files '
  + 'and reaches the network as it sees fit, as soon as the task runs. Make the task only if that is what you want.';
/* The same for a command whose result wakes a conversation that runs every tool without asking. */
const WAKE_UNASKED_TEXT = 'The conversation it wakes runs every tool without asking: what the command prints goes to its agent, and can steer what the agent '
  + 'does with nobody watching. Make the task only if you trust that output.';
/* And for one whose result starts new conversations that do. */
const WAKE_NEW_UNASKED_TEXT = 'Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files '
  + 'and reaches the network as it sees fit, and what the command prints goes to it and can steer what it does. Make the task only if that is what you want.';
/* The confirmation the form asks for `task` that would let its agent run every tool unasked: its title and words by
   what the task lets run, and its button as the form's own, Create for a new task and Save for a change (`editing`). */
function unaskedAsk(task, editing) {
  const command = !!task && task.kind === 'command';
  const fresh = command && !!task.target && task.target.kind === 'new';
  const name = `"${String((task && task.name) || 'This task')}"`;
  return {
    message: fresh ? `${name} wakes new conversations that run without asking` : command ? `${name} wakes a conversation that runs without asking`
      : `${name} runs its conversations without asking`,
    detail: fresh ? WAKE_NEW_UNASKED_TEXT : command ? WAKE_UNASKED_TEXT : UNASKED_TEXT,
    button: editing ? 'Save Anyway' : 'Create Anyway',
  };
}
const POLL_MS = 30000;
const SHOW = 'Show Scheduled Tasks';
/* The button of the notification of tasks that wait for approval: for one, and for several. */
const SHOW_TASK = 'Show Task';
const SHOW_TASKS = 'Show Tasks';
/* The user's answer about the entry that starts the host while VS Code is closed: true, false, or none yet. */
const CONSENT_KEY = 'agentTower.scheduledTasks.autostart';
/* When the summary last looked at launcher.log. */
const LAUNCHER_SEEN_KEY = 'agentTower.scheduledTasks.launcherSeen';
/* The keys of the view's groups folded in this window (view.js groupKeyOf), in its workspace state. */
const FOLDED_KEY = 'agentTower.scheduledTasks.folded';
const ALLOW = 'Allow';
const ONLY_OPEN = 'Only While VS Code Is Open';
const ASK_TEXT = 'Scheduled tasks can run while VS Code is closed. For that, Agent Tower adds two lines to your crontab that start its '
  + 'background process when the machine starts and every minute; they go once no task needs them or Agent Tower is uninstalled. '
  + 'Without them, tasks run only while VS Code is open.';
/* What the question says on each system (src/agent-host/autostart.js): on macOS and Windows the host starts only once
   the user has logged in, which it says, as starting it before that takes a system service Agent Tower does not
   install. */
const ASK_TEXTS = Object.freeze({
  linux: ASK_TEXT,
  darwin: 'Scheduled tasks can run while VS Code is closed. For that, Agent Tower adds a LaunchAgent that starts its background process '
    + 'when you log in and every minute; it goes once no task needs it or Agent Tower is uninstalled. On macOS tasks run only once '
    + 'you have logged in, with or without VS Code open. Without it, tasks run only while VS Code is open.',
  win32: 'Scheduled tasks can run while VS Code is closed. For that, Agent Tower adds a scheduled task to Windows that starts its '
    + 'background process when you sign in and every 5 minutes; it goes once no task needs it or Agent Tower is uninstalled. On Windows '
    + 'tasks run only once you have signed in, with or without VS Code open. Without it, tasks run only while VS Code is open.',
});
const askTextOf = (platform) => ASK_TEXTS[platform] || ASK_TEXT;

/* Whether a task of this machine in `list` (schedules.list's answer) wants the entry, as the host's core judges it
   (src/schedules/scheduler.js reckon): one of an agent whose conversations the host can continue with no window
   (src/engines/registry.js resumesWithoutWindow). */
const runsClosed = (target) => {
  if (target && target.kind === 'none') return true;
  const d = require('../engines/registry').byId(String((target && target.engine) || ''));
  return !!d && (target.kind === 'new' ? d.startsWithoutWindow : d.resumesWithoutWindow) === true;
};
/* A task that runs a command runs with no window while command tasks are on (schedules.list commands). */
const entryNeeded = (list) => !!list && list.on === true && Array.isArray(list.tasks) && list.tasks.some((x) => x && x.task && !x.readOnly && x.state
  && x.task.target && (x.task.target.kind === 'conversation' || (x.task.target.kind === 'new' && list.newConversations === true)
    || (x.task.kind === 'command' && x.task.target.kind === 'none' && list.commands === true))
  && x.state.status === 'active' && x.task.whenClosed !== false && runsClosed(x.task.target)
  && x.task.approval && x.task.approval.state === 'approved' && x.task.approval.revision === x.task.revision);

function create(deps) {
  const { vscode } = deps;
  const say = (l) => { try { deps.say(l); } catch (_) { /* not logged */ } };
  const now = () => (deps.now ? deps.now() : Date.now());
  const memo = deps.context && deps.context.globalState;
  const trusted = () => { try { return deps.trusted() !== false; } catch (_) { return false; } };
  const conf = () => vscode.workspace.getConfiguration('agentTower.chat');
  const on = () => { try { return conf().get('scheduledTasks', false) === true; } catch (_) { return false; } };
  const background = () => { try { return conf().get('runInBackground', true) !== false; } catch (_) { return true; } };
  const newOn = () => { try { return conf().get('scheduledNewConversations', true) !== false; } catch (_) { return true; } };
  const cmdOn = () => { try { return conf().get('scheduledCommands', true) !== false; } catch (_) { return true; } };
  /* Whether the form offers a task that runs a command: the setting is on and the host has such tasks. */
  const commandsOffered = () => on() && cmdOn() && !!list && Array.isArray(list.kinds) && list.kinds.includes('command');
  const tempMinutes = () => { try { const v = Math.round(Number(vscode.workspace.getConfiguration('agentTower.temporaryConversations').get('deleteAfterMinutes', 10))); return v >= 1 && v <= 1440 ? v : 10; } catch (_) { return 10; } };
  const removeDays = () => { try { const v = conf().get('scheduledTasksRemoveOneTimeAfterDays', REMOVE_DAYS); return Number.isInteger(v) && v >= 0 ? v : REMOVE_DAYS; } catch (_) { return REMOVE_DAYS; } };
  const lang = () => { try { return langOf(vscode.env && vscode.env.language); } catch (_) { return 'en'; } };
  const machine = deps.machine || machineId();
  const engineOf = (sourceId) => { try { return require('../agent-host/module-api').engineOfSource(sourceId); } catch (_) { return ''; } };
  const sourceOf = (engine) => { try { return require('../agent-host/module-api').sourceIdOf(engine); } catch (_) { return ''; } };
  const stopped = () => { try { return deps.stopped ? deps.stopped() === true : require('../agent-host/stopped').marked(require('../agent-host/dirs').dirs()); } catch (_) { return false; } };

  let link = null, client = null, subs = [], closed = false;
  let list = null, host = { state: 'loading', reason: '' }, reading = null, again = false, told = false;
  /* The entry as this window or the host last made it, whether it is to be made again after the next read of the list,
     and whether this window asked the user already. */
  let entry = null, entryDue = true, asked = false, entrying = null;
  const platform = deps.platform || process.platform;
  const autostart = deps.autostart !== undefined ? deps.autostart : { reconcile: (o) => require('../agent-host/autostart').reconcile(o) };
  const dirsHere = () => require('../agent-host/dirs').dirs(deps.base || undefined);
  const extensionDirs = () => { const p = deps.context && deps.context.extensionPath; return typeof p === 'string' && p ? [path.dirname(p)] : []; };
  const consentOf = () => { try { const v = memo && memo.get(CONSENT_KEY); return typeof v === 'boolean' ? v : null; } catch (_) { return null; } };
  const open = new Set();
  /* The view's groups folded in this window, as its workspace state keeps them (FOLDED_KEY); for this window's life
     alone when it has none. */
  const workspaceState = deps.context && deps.context.workspaceState;
  const folded = new Set((() => { try { const v = workspaceState && workspaceState.get(FOLDED_KEY); return Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []; } catch (_) { return []; } })());
  const keepFolded = () => {
    if (!workspaceState || typeof workspaceState.update !== 'function') return;
    Promise.resolve(workspaceState.update(FOLDED_KEY, folded.size ? [...folded].sort() : undefined)).catch(() => {});
  };
  /* The runs this window has marked seen, so that a task left open does not ask again for the same ones. */
  const marked = new Set();
  /* The chat pages that follow what page.of() gives. */
  const pageHeard = new Set();
  const tellPages = () => { for (const fn of [...pageHeard]) { try { fn(); } catch (e) { say(`scheduled tasks: a chat page: ${(e && e.message) || e}`); } } };

  const allRows = () => {
    let a = [], b = [];
    try { a = (deps.rows && deps.rows()) || []; } catch (_) { a = []; }
    try { b = (deps.others && deps.others()) || []; } catch (_) { b = []; }
    const temp = (r) => { try { return !!deps.isTemporary && deps.isTemporary(r.sourceId, r.sessionId) === true; } catch (_) { return false; } };
    return [...a, ...b].map((r) => (r && temp(r) ? { ...r, temporary: true } : r));
  };
  const folders = () => { try { return (deps.folders && deps.folders()) || []; } catch (_) { return []; } };
  /* A task's conversation as the lists name it. */
  const titleOf = (target) => {
    const t = target || {};
    const sourceId = sourceOf(t.engine);
    const r = sourceId ? allRows().find((x) => x && x.sourceId === sourceId && x.sessionId === t.sessionId) : null;
    return { title: r ? withoutMarks(String(r.title || '')).trim() : '', sourceId, sessionId: String(t.sessionId || '') };
  };
  /* What names a task's conversation everywhere: the lists' title by its session id, else the one the task keeps. */
  const nameOf = (target) => viewPart.conversationName(target, titleOf(target).title);
  /* Where a task sends, as the approval dialog says it: its conversation's name and agent, or the folder and agent of
     the new conversation it starts each time. */
  const targetName = (target) => viewPart.targetText(target, target && target.kind === 'conversation' ? titleOf(target).title : '');
  const needed = () => entryNeeded(list);
  const entryShown = () => {
    const e = entry || (list && list.autostart) || null;
    return e ? Object.assign({}, e, { needed: needed(), consent: consentOf() }) : (needed() ? { state: 'absent', reason: null, needed: true, consent: consentOf() } : null);
  };
  /* The task the view is to scroll to, { id, token }, until its page says it did. */
  let revealTarget = null;
  const model = () => Object.assign(viewPart.model(list, { now: now(), folders: folders(), machine, trusted: trusted(), background: background(), host, titleOf, open, folded, entry: entryShown(),
    consent: consentOf(), platform, lang: lang() }), { reveal: revealTarget });
  const view = viewPart.create({ vscode, model, say, onMessage: (msg) => act(msg) });
  view.onDidShow(() => { refresh(); });

  const readerZone = () => { try { return (deps.readerZone && deps.readerZone()) || ''; } catch (_) { return ''; } };
  /* The folders a new conversation may work in: this window's, then the trusted ones of this machine's windows. */
  const newFolders = () => {
    const own = folders().filter((f) => typeof f === 'string' && path.isAbsolute(f));
    let more = [];
    try { more = deps.trustedFolders ? deps.trustedFolders() : require('../agent-host/trust').trustedFolders(deps.base ? { base: deps.base } : {}); } catch (_) { more = []; }
    const real = (f) => { try { return require('fs').realpathSync(f); } catch (_) { return f; } };
    const mine = own.map(real);
    /* A folder named in two ways (a short name on Windows, another case where names have none) is one: told apart by
       the system's real path, while each is offered as it is named. */
    const { realPath } = require('../folders');
    const same = process.platform === 'win32' || process.platform === 'darwin' ? (f) => realPath(f).toLowerCase() : (f) => realPath(f);
    const seen = new Set(mine.map(same));
    return mine.map((f) => ({ path: f, here: true })).concat(more.filter((f) => typeof f === 'string' && !seen.has(same(f))).map((f) => ({ path: f, here: false })));
  };
  const confirmUnasked = async (task, editing) => {
    const ask = unaskedAsk(task, editing);
    return (await vscode.window.showWarningMessage(ask.message, { modal: true, detail: ask.detail }, ask.button)) === ask.button;
  };
  const forms = formPart.createForms({ vscode, client: { create: (t) => ask().create(t), update: (...a) => ask().update(...a) },
    choices: () => formPart.choicesOf(allRows(), { folders: folders(), engineOf, platform }), readerZone, now, say,
    newOn: () => on() && newOn(), tempMinutes, folders: newFolders, commandsOn: commandsOffered,
    wakeOn: () => commandsOffered() && Array.isArray(list.wakes) && list.wakes.includes('conversation'),
    wakeNewOn: () => commandsOffered() && on() && newOn() && Array.isArray(list.wakes) && list.wakes.includes('new'), platform, newChoices: (engine) => ask().newChoices(engine), confirmUnasked,
    newAgentsValue: () => vscode.workspace.getConfiguration('agentTower.sessions').get('newConversationAgents', {}),
    newBarAgent: () => (deps.newAgent ? engineOf(deps.newAgent()) : ''),
    missingAgents: () => (deps.missingAgents ? deps.missingAgents() : []),
    front: () => { try { const f = deps.front(); return f && f.sourceId && f.sessionId ? `${f.sourceId}\n${f.sessionId}` : ''; } catch (_) { return ''; } },
    onSaved: () => refresh(),
    reopen: async (id) => { await refresh(); return itemOf(id); } });

  /* Opens the conversation of host key `k` (`<engine>:<session id>`), as one a run started. */
  const openKey = async (k) => {
    const key = String(k || ''), i = key.indexOf(':');
    const sourceId = i > 0 ? sourceOf(key.slice(0, i)) : '';
    if (sourceId) await Promise.resolve(vscode.commands.executeCommand('agentTower.openConversation', { sourceId, sessionId: key.slice(i + 1), title: '' })).catch(() => {});
  };
  /* Opens the conversation that run `run` of task `id` started, unless it was a temporary one since deleted, as the
     latest list says of the runs it has, else the run as it was drawn: a view or history tab drawn before then still
     has the link. */
  const openRun = async (id, run) => {
    const item = itemOf(id);
    const latest = item && Array.isArray(item.lastRuns) && run ? item.lastRuns.find((r) => r && r.runId === run.runId) : null;
    const r = latest || run;
    if (r && r.temporary && r.temporary.state === 'deleted') { noticeTime.info(vscode, 'The temporary conversation this run started was deleted.'); return; }
    if (r) await openKey(r.conversationKey);
  };
  /* Opens the log of run `run` of task `id`, as the latest list has the run, else as it was drawn; says when it was
     deleted. */
  const openLog = async (id, run) => {
    const item = itemOf(id);
    const latest = item && Array.isArray(item.lastRuns) && run ? item.lastRuns.find((r) => r && r.runId === run.runId) : null;
    const c = ((latest || run) && (latest || run).command) || {};
    const file = !c.logGone && typeof c.log === 'string' && path.isAbsolute(c.log) ? c.log : '';
    if (!file || !require('fs').existsSync(file)) { noticeTime.info(vscode, 'The log of this run was deleted.'); return; }
    try { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)), { preview: true }); }
    catch (e) { noticeTime.warning(vscode, `The log was not opened: ${String((e && e.message) || e).slice(0, 200)}.`); }
  };
  /* The window action `notice` (src/agent-host/schedules.js noticeFor): shown at once, its buttons heard after it
     answered. */
  const notice = (args) => {
    const a = args && typeof args === 'object' ? args : {};
    const text = typeof a.text === 'string' ? a.text.slice(0, 600) : '';
    if (closed || !on() || !text) return { outcome: 'notHere' };
    const taskId = typeof a.taskId === 'string' ? a.taskId : '';
    const log = typeof a.log === 'string' && path.isAbsolute(a.log) ? a.log : '';
    Promise.resolve(noticeTime.warning(vscode, text, ...[SHOW_RUNS].concat(log ? [OPEN_LOG] : []))).then((pick) => {
      if (closed) return undefined;
      if (pick === SHOW_RUNS) { if (taskId) { open.add(taskId); reveal([taskId]); } return showView(); }
      if (pick === OPEN_LOG) return openLog(taskId, { runId: String(a.runId || ''), command: { log } });
      return undefined;
    }).catch((e) => say(`scheduled tasks: a notice: ${(e && e.message) || e}`));
    return { outcome: 'shown' };
  };
  const history = historyPart.createHistory({ vscode, client: { history: (...a) => ask().history(...a), markSeen: (...a) => ask().markSeen(...a) }, now, say, openKey, openRun, openLog,
    nameOf: (task) => (task && task.target && task.target.kind === 'conversation' ? nameOf(task.target) : task && task.target && task.target.kind === 'new' ? targetName(task.target) : '') });

  /* ── Renamed conversations ── */
  /* The names of the tasks' conversations when what shows them was last drawn, and the title this window last had
     the host keep for each task. */
  let namesDrawn = '';
  const keptTitle = new Map();
  const namesNow = () => JSON.stringify((list && Array.isArray(list.tasks) ? list.tasks : []).filter((x) => x && x.task && x.task.target && x.task.target.kind === 'conversation')
    .map((x) => [x.task.id, nameOf(x.task.target)]));
  /* Has the host keep, as each task's title, the name the lists give its conversation now where the task keeps another. */
  function keepTitles() {
    if (closed || !trusted() || host.state !== 'ok' || !list || !Array.isArray(list.tasks)) return;
    for (const x of list.tasks) {
      const t = x && x.task && x.task.target;
      if (!t || t.kind !== 'conversation' || x.readOnly) continue;
      const live = titleOf(t).title;
      if (!live || live === String(t.title || '').trim() || keptTitle.get(x.task.id) === live) continue;
      keptTitle.set(x.task.id, live);
      ask().retitle(x.task.id, live).then((r) => { if (!r || !r.title) say(`scheduled tasks: the new title of the conversation of task ${x.task.id} was not kept: ${(r && (r.refused || r.failed)) || 'no answer'}`); });
    }
  }
  /* The session list changed: what names a task's conversation is drawn again where a name changed. */
  function renamed() {
    if (closed || !on() || !list) return;
    if (namesNow() !== namesDrawn) {
      paint();
      history.renamed();
      forms.retitle(formPart.choicesOf(allRows(), { folders: folders(), engineOf, platform }));
    }
    keepTitles();
  }
  const rowsSub = typeof deps.onRowsChange === 'function' ? (() => { try { return deps.onRowsChange(() => renamed()); } catch (_) { return null; } })() : null;

  /* ── The alarm clocks ── */
  let alarmKeys = Object.freeze([]);
  /* Those only command tasks wake. */
  let commandKeys = [];
  const alarmHeard = new Set();
  function noteAlarms() {
    const opts = { on: on(), background: background(), now: now() };
    const next = closed ? [] : targetsOf(on() ? list : null, opts);
    const byCommand = closed ? [] : byCommandOf(on() ? list : null, opts);
    if (next.join('\n') === alarmKeys.join('\n') && byCommand.join('\n') === commandKeys.join('\n')) return;
    alarmKeys = Object.freeze(next);
    commandKeys = byCommand;
    for (const fn of [...alarmHeard]) { try { fn(); } catch (e) { say(`scheduled tasks: the alarm clocks: ${(e && e.message) || e}`); } }
  }
  const alarms = Object.freeze({
    keys: () => alarmKeys,
    has: (sourceId, sessionId) => { const e = engineOf(sourceId); return !!e && typeof sessionId === 'string' && alarmKeys.includes(`${e}:${sessionId}`); },
    /* The clock's hover for a conversation only command tasks wake, '' for another. */
    wordsOf: (sourceId, sessionId) => { const e = engineOf(sourceId); return e && typeof sessionId === 'string' && commandKeys.includes(`${e}:${sessionId}`) ? COMMAND_WORDS : ''; },
    onDidChange(fn) {
      if (typeof fn !== 'function') return { dispose() {} };
      alarmHeard.add(fn);
      return { dispose: () => { alarmHeard.delete(fn); } };
    },
  });

  /* ── Tasks that wait for the user's approval ── */
  /* Those of the latest list that an Approve in this window answers: not one of another machine or a newer build. */
  const waitingItems = () => (!closed && on() && list && Array.isArray(list.tasks)
    ? list.tasks.filter((x) => x && x.task && typeof x.task.id === 'string' && !x.readOnly && pagePart.waitsForApproval(x.task, x.state)) : []);
  /* The key that one wait is told under: the task, its revision, and for a command that waits again at the same revision
     because its files changed, when that wait began. */
  const waitKeyOf = (task) => {
    const a = (task && task.approval) || {};
    return `approval:${task.id}:${Number(task.revision) || 0}${a.again === true ? `:again:${Number(a.askedAt) || 0}` : ''}`;
  };
  let approvalCount = 0;
  const approvalHeard = new Set();
  function noteApprovals() {
    const n = waitingItems().length;
    if (n === approvalCount) return;
    approvalCount = n;
    for (const fn of [...approvalHeard]) { try { fn(); } catch (e) { say(`scheduled tasks: the count of approvals: ${(e && e.message) || e}`); } }
  }
  const approvals = Object.freeze({
    count: () => approvalCount,
    onDidChange(fn) {
      if (typeof fn !== 'function') return { dispose() {} };
      approvalHeard.add(fn);
      return { dispose: () => { approvalHeard.delete(fn); } };
    },
  });
  /* The view's badge: the run results not seen, the tasks that wait for approval, and the tasks the scheduler paused by
     itself that have no result not seen, as a folded group's head counts them (view.js lookOf), so that no group counts
     more than the view. */
  const badgeText = (unseen, waits, paused = 0) => [unseen ? `${unseen} scheduled task result${unseen === 1 ? '' : 's'} not seen yet` : '',
    waits ? `${waits} task${waits === 1 ? '' : 's'} waiting for your approval` : '',
    paused ? `${paused} task${paused === 1 ? '' : 's'} the scheduler paused` : ''].filter(Boolean).join(', ');

  const paint = () => {
    namesDrawn = namesNow();
    noteApprovals();
    const m = model();
    view.badge(m.unseen + approvalCount + m.selfPaused, badgeText(m.unseen, approvalCount, m.selfPaused));
    view.paint();
    noteAlarms();
    tellPages();
    return m;
  };
  const itemOf = (id) => (list && Array.isArray(list.tasks) ? list.tasks.find((x) => x && x.task && x.task.id === id) || null : null);
  /* The keys of the groups the latest list has. */
  const groupKeys = () => new Set(list && Array.isArray(list.tasks) ? list.tasks.filter((x) => x && x.task && typeof x.task.id === 'string').map((x) => viewPart.groupKeyOf(x.task, platform)) : []);

  /* ── Folded groups ── */
  /* The tasks whose group opens for what shows their runs, once the list has them. */
  const revealing = new Set();
  function unfoldRevealed() {
    if (!revealing.size || !list || !Array.isArray(list.tasks)) return;
    let changed = false;
    for (const id of [...revealing]) {
      const item = itemOf(id);
      if (!item) continue;
      revealing.delete(id);
      if (folded.delete(viewPart.groupKeyOf(item.task, platform))) changed = true;
    }
    if (changed) keepFolded();
  }
  const reveal = (ids) => { for (const id of ids || []) if (typeof id === 'string' && id) revealing.add(id); unfoldRevealed(); };
  /* A fold whose folder has no task in the list the host gave goes. */
  function pruneFolded() {
    if (!folded.size || !list || !Array.isArray(list.tasks)) return;
    const keys = groupKeys();
    let changed = false;
    for (const k of [...folded]) if (!keys.has(k)) { folded.delete(k); changed = true; }
    if (changed) keepFolded();
  }

  /* ── A conversation asked to delete a task it did not make ── */
  /* What the notification says: the conversation that asked by the name the lists give it (else the title the host
     gave), the task by its number and name, and what Delete and Keep do with it. */
  const askText = (a) => {
    const t = a.target && typeof a.target === 'object' ? a.target : {};
    const live = t.kind === 'conversation' && t.key === a.key ? titleOf(t).title : '';
    const conv = live || String(a.title || '').trim() || (t.kind === 'conversation' && t.key === a.key ? viewPart.conversationName(t) : '');
    const who = conv ? `The conversation "${conv}"` : 'A conversation';
    const goes = t.kind === 'new' ? (t.temporary === true ? 'its temporary conversations are deleted' : 'each conversation it started is archived once nothing runs in it')
      : 'its conversation stays as it is';
    const kept = a.from === 'pending' ? 'Keep puts it back to wait for your approval.' : 'Keep lets it run on its schedule again.';
    return `${who} asked to delete the scheduled task ${require('./words').labelOf(a.name, a.number)}. It did not make that task, so the task is paused until you choose. `
      + `Delete removes it; ${goes}. ${kept}`;
  };
  /* The host's window action scheduleAsk: the notification, shown without waiting for the user's pick. */
  const stopAsked = (a) => {
    if (closed || !on() || !trusted()) return { outcome: 'notHere', reason: closed || !on() ? 'scheduled tasks are off in this window' : 'this window is not trusted' };
    const id = String((a && a.id) || '');
    if (!/^[0-9a-f]{12}$/.test(id)) return { outcome: 'refused', reason: 'no task was named' };
    const label = require('./words').labelOf(a.name, a.number);
    Promise.resolve(noticeTime.warning(vscode, askText(a), 'Delete', 'Keep')).then(async (pick) => {
      if (closed || (pick !== 'Delete' && pick !== 'Keep')) return;
      const r = pick === 'Delete' ? await ask().remove(id) : await ask().keep(id);
      const failed = !r ? 'no answer' : r.refused ? require('./words').reasonText(r.refused) : r.gone ? 'the background process is not running'
        : r.unsupported ? 'the background process runs an earlier build of Agent Tower' : r.failed || '';
      if (failed) noticeTime.warning(vscode, `${label} was not ${pick === 'Delete' ? 'deleted' : 'kept'}: ${failed}.`);
      await refresh();
    }).catch((e) => say(`scheduled tasks: ${(e && e.message) || e}`));
    return { outcome: 'shown', reason: '' };
  };

  /* ── The link ── */
  /* With the setting off and never on, nothing is written: a host with no file takes it as off. A change of the setting
     is always written, and so is a file that still says on. */
  const writeEnabled = (always = false) => {
    if (!trusted()) return;
    if (!on() && !always && (enabledFile.read(...(deps.base ? [deps.base] : [])) || {}).enabled !== true) return;
    const r = enabledFile.write(on(), { ...(deps.base ? { base: deps.base } : {}), now: now(), runInBackground: background(), autostart: consentOf(), newConversations: newOn(), commands: cmdOn(),
      deleteAfterMinutes: tempMinutes(), removeOneTimeAfterDays: removeDays() });
    if (!r.written) say(`scheduled tasks: ${enabledFile.FILE} not written: ${r.reason}`);
    else entryDue = true;
  };
  function ask() {
    if (!client) {
      const actions = { notice, scheduleAsk: stopAsked };
      link = deps.link ? deps.link({ actions }) : require('../agent-host/remote').connectWindow({ log: say, actions, shouldReconnect: () => !closed && on() });
      client = createClient({ link: () => link, log: say });
      subs.push(client.onConnect(() => { writeEnabled(); refresh(); }));
      subs.push(client.onChanged((id) => { refresh(); history.changed(id); }));
    }
    return client;
  }
  function stop() {
    history.dispose();
    for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } }
    if (link) { try { link.dispose(); } catch (_) { /* gone */ } }
    link = null; client = null; list = null; host = { state: 'loading', reason: '' };
  }

  /* ── Reading the list ── */
  function refresh() {
    if (closed || !on()) return Promise.resolve();
    if (reading) { again = true; return reading; }
    reading = (async () => {
      const r = await ask().list();
      if (r && Array.isArray(r.tasks)) { list = r; host = { state: 'ok', reason: '' }; pruneFolded(); unfoldRevealed(); }
      else if (r && r.gone) host = { state: stopped() ? 'stopped' : 'gone', reason: '' };
      else if (r && r.unsupported) host = { state: 'unsupported', reason: '' };
      else host = { state: 'failed', reason: (r && r.failed) || 'no answer' };
      const m = paint();
      if (host.state === 'ok') {
        keepTitles();
        readViews();
        if (await markShown(m)) again = true;
        if (!told) { told = true; await tell(); }
        await tellApprovals();
        if (entryDue || (needed() && consentOf() === null && !asked)) reviewEntry();
      }
    })().catch((e) => say(`scheduled tasks: ${(e && e.message) || e}`)).finally(() => {
      reading = null;
      if (again) { again = false; refresh(); }
    });
    return reading;
  }
  /* The unseen runs of the open tasks, once the view shows them, which it does not in a folded group; whether it marked
     any. */
  async function markShown(m) {
    if (!view.visible()) return false;
    let any = false;
    for (const g of m.groups) {
      if (g.folded) continue;
      for (const r of g.rows) {
        if (!r.open) continue;
        const ids = r.runs.filter((x) => x.unseen && x.runId && !marked.has(x.runId)).map((x) => x.runId);
        if (!ids.length) continue;
        for (const id of ids) marked.add(id);
        await ask().markSeen(r.id, ids);
        any = true;
      }
    }
    return any;
  }
  /* ── The entry that starts the host while VS Code is closed ── */
  async function answer(v) {
    if (memo && typeof memo.update === 'function') await Promise.resolve(memo.update(CONSENT_KEY, v)).catch(() => {});
    writeEnabled(true);
  }
  /* Asks once in this window whether the entry may be written; resolves the answer, null when the user did not give
     one. */
  async function askConsent() {
    asked = true;
    let pick;
    try { pick = await noticeTime.info(vscode, askTextOf(platform), ALLOW, ONLY_OPEN); } catch (_) { pick = undefined; }
    if (pick === ALLOW) { await answer(true); return true; }
    if (pick === ONLY_OPEN) { await answer(false); return false; }
    return null;
  }
  /* Makes the entry be as the list and the user's answer want it, here with this window's extensions folder, then in the
     host. */
  function reviewEntry() {
    if (entrying) return entrying;
    entryDue = false;
    entrying = (async () => {
      if (!trusted() || !list || closed || !autostart) return;
      const need = needed();
      let consent = consentOf();
      const answered = need && consent === null && !asked;
      if (answered) consent = await askConsent();
      const wanted = need && consent === true;
      let r;
      try { r = await autostart.reconcile({ wanted, d: dirsHere(), extensionDirs: extensionDirs(), log: say, ...(autostart.backend ? { backend: autostart.backend } : {}) }); } catch (e) { r = { state: 'failed', reason: `crontab-failed: ${(e && e.message) || e}` }; }
      entry = { state: r.state, reason: r.reason || null, wanted, needed: need, consent, at: now() };
      if (r.state === 'failed') say(`scheduled tasks: the entry that starts the background process was not made: ${r.reason}`);
      /* The host's own reading of the entry is made again once this one changed it or the user answered. */
      if (r.changed || (answered && consent !== null)) await Promise.resolve(ask().entry ? ask().entry() : null).catch(() => null);
      paint();
    })().catch((e) => say(`scheduled tasks: the entry: ${(e && e.message) || e}`)).finally(() => { entrying = null; });
    return entrying;
  }

  /* The summary of what ran while nobody looked, once in this window, for what no window has told yet, with what the
     launcher could not do since the summary last looked. The list goes on being read while the notification waits for
     the user. */
  async function tell() {
    let news = null;
    try {
      const seen = Number(memo && memo.get(LAUNCHER_SEEN_KEY, 0)) || 0;
      news = summary.launcherNews(require('../agent-host/launcher').logOf(dirsHere()), seen);
      if (news.latest > seen && memo && typeof memo.update === 'function') await Promise.resolve(memo.update(LAUNCHER_SEEN_KEY, news.latest)).catch(() => {});
    } catch (_) { news = null; }
    const s = summary.summaryOf(list, summary.toldOf(memo));
    const problems = news && news.problems.length ? news : null;
    if (!s && !problems) return;
    if (s) await summary.remember(memo, s.keys);
    const text = [s ? summary.textOf(s) : '', problems ? summary.launcherText(problems, platform) : ''].filter(Boolean).join(' ');
    Promise.resolve(noticeTime.info(vscode, text, SHOW)).then((pick) => {
      if (pick !== SHOW || closed) return undefined;
      for (const id of s ? s.ids : []) open.add(id);
      reveal(s ? s.ids : []);
      return showView();
    }).catch((e) => say(`scheduled tasks: ${(e && e.message) || e}`));
  }

  const showView = () => Promise.resolve(vscode.commands.executeCommand(`${viewPart.VIEW}.focus`)).catch(() => {}).then(() => refresh());

  /* ── Telling of the tasks that wait for approval ── */
  const focused = () => {
    try { return typeof deps.focused === 'function' ? deps.focused() === true : !!vscode.window.state && vscode.window.state.focused === true; } catch (_) { return false; }
  };
  /* Whether this window shows the conversation of host key `key` in front, where its card is. */
  const inFrontKey = (key) => {
    const k = String(key || ''), i = k.indexOf(':');
    const sourceId = i > 0 ? sourceOf(k.slice(0, i)) : '';
    try { return !!sourceId && typeof deps.shownInFront === 'function' && deps.shownInFront(sourceId, k.slice(i + 1)) === true; } catch (_) { return false; }
  };
  /* What the notification says of one task that waits: what made it wait, and for a task a model asked for, the
     conversation that asked, by the name the lists give it, else the title the task keeps. */
  function waitText(item) {
    const t = item.task, a = t.approval || {};
    const label = require('./words').labelOf(t.name, item.number);
    if (a.again === true) return `The files of the scheduled task ${label} changed since you approved it. It waits for your approval again.`;
    if (Number(t.revision) > 1) return `The scheduled task ${label} changed, and the change waits for your approval.`;
    const by = t.createdBy || {};
    if (by.kind !== 'model') return `The scheduled task ${label} waits for your approval.`;
    const k = String(by.key || ''), i = k.indexOf(':');
    const conv = ((i > 0 ? titleOf({ engine: k.slice(0, i), sessionId: k.slice(i + 1) }).title : '') || String(by.title || '').trim()).replace(/\s+/g, ' ');
    return `${conv ? `The conversation "${conv}"` : 'A conversation'} asked for the scheduled task ${label}. It does not run until you approve it.`;
  }
  /* The view opened on tasks `ids`: their groups and arrows open, and the first scrolled to. */
  const showTasks = (ids) => {
    for (const id of ids) open.add(id);
    reveal(ids);
    if (ids.length) revealTarget = { id: ids[0], token: crypto.randomBytes(6).toString('hex') };
    return showView();
  };
  /* Tells, in the focused window, of the waits for approval no window has told yet; resolves once what is told is kept. */
  async function tellApprovals() {
    if (closed || !on() || !trusted() || !focused()) return;
    const told = summary.toldOf(memo);
    const fresh = waitingItems().filter((x) => !told.has(waitKeyOf(x.task)));
    if (!fresh.length) return;
    await summary.remember(memo, fresh.map((x) => waitKeyOf(x.task)));
    const inFront = (t) => (!!t.createdBy && t.createdBy.kind === 'model' && inFrontKey(t.createdBy.key)) || (!!t.target && t.target.kind === 'conversation' && inFrontKey(t.target.key));
    const shown = fresh.filter((x) => !inFront(x.task));
    if (!shown.length || closed) return;
    const ids = shown.map((x) => x.task.id);
    const button = shown.length === 1 ? SHOW_TASK : SHOW_TASKS;
    Promise.resolve(noticeTime.info(vscode, shown.length === 1 ? waitText(shown[0]) : `${shown.length} scheduled tasks wait for your approval.`, button)).then((pick) => {
      if (pick !== button || closed) return undefined;
      return showTasks(ids);
    }).catch((e) => say(`scheduled tasks: ${(e && e.message) || e}`));
  }
  /* A window that gets the focus reads the list, and tells what waits then. */
  const focusSub = typeof vscode.window.onDidChangeWindowState === 'function'
    ? (() => { try { return vscode.window.onDidChangeWindowState((s) => { if (s && s.focused === true && on() && !closed) refresh(); }); } catch (_) { return null; } })() : null;

  /* ── What the page asks ── */
  async function act(msg) {
    if (!msg || typeof msg !== 'object' || closed) return;
    /* The page scrolled to the task it was asked to. */
    if (msg.type === 'revealed' && typeof msg.token === 'string') {
      if (revealTarget && revealTarget.token === msg.token) { revealTarget = null; paint(); }
      return;
    }
    if (msg.type === 'toggle' && typeof msg.id === 'string') {
      if (open.has(msg.id)) open.delete(msg.id); else open.add(msg.id);
      if (await markShown(paint())) await refresh();
      return;
    }
    /* A group's head: folds it, or opens it again; only a group the list has is folded. */
    if (msg.type === 'fold' && typeof msg.key === 'string') {
      if (folded.has(msg.key)) folded.delete(msg.key);
      else if (groupKeys().has(msg.key)) folded.add(msg.key);
      else return;
      keepFolded();
      if (await markShown(paint())) await refresh();
      return;
    }
    if (msg.type === 'openRun' && typeof msg.id === 'string' && typeof msg.runId === 'string') {
      const item = itemOf(msg.id);
      const run = item && Array.isArray(item.lastRuns) ? item.lastRuns.find((r) => r && r.runId === msg.runId) : null;
      if (run) await openRun(msg.id, run);
      return;
    }
    if (msg.type === 'openLog' && typeof msg.id === 'string' && typeof msg.runId === 'string') {
      const item = itemOf(msg.id);
      const run = item && Array.isArray(item.lastRuns) ? item.lastRuns.find((r) => r && r.runId === msg.runId) : null;
      if (run) await openLog(msg.id, run);
      return;
    }
    if (msg.type === 'open' && typeof msg.id === 'string') {
      const item = itemOf(msg.id);
      const t = item ? titleOf(item.task.target) : null;
      if (t && t.sourceId && t.sessionId) await Promise.resolve(vscode.commands.executeCommand('agentTower.openConversation', { sourceId: t.sourceId, sessionId: t.sessionId, title: t.title })).catch(() => {});
      return;
    }
    if (msg.type !== 'act') return;
    const a = msg.act, item = itemOf(msg.id);
    if (a === 'new') { await newTask(); return; }
    if (a === 'pauseAll') { await pauseAll(); return; }
    if (a === 'resumeAll') { await resumeAll(); return; }
    if (a === 'retry') { await ask().running(); await refresh(); return; }
    if (a === 'openBackground') { await Promise.resolve(vscode.commands.executeCommand('workbench.action.openSettings', 'agentTower.chat.runInBackground')).catch(() => {}); return; }
    if (a === 'restartHost') { await Promise.resolve(vscode.commands.executeCommand('agentTower.chat.restartBackgroundHost')).catch(() => {}); await refresh(); return; }
    if (a === 'allowClosed' && trusted()) { await answer(true); await reviewEntry(); return; }
    if (a === 'onlyOpen' && trusted()) { await answer(false); await reviewEntry(); return; }
    if (a === 'entryRetry' && trusted()) { await reviewEntry(); return; }
    /* The history changes nothing, so a window that is not trusted shows it too. */
    if (a === 'history') { if (item) history.open(item); return; }
    if (!item || !trusted()) return;
    /* The task as the dialogs and notices name it: its number and its name (words.js labelOf). */
    const name = require('./words').labelOf(item.task.name, item.number);
    let r = null;
    if (a === 'edit') { await afterLook(() => forms.open(item)); return; }
    if (a === 'approve' || a === 'reject') { await decide(item, a === 'approve'); return; }
    if (a === 'remove') {
      const yes = 'Delete';
      const starts = item.task.target && item.task.target.kind === 'new';
      const temp = starts && item.task.target.temporary === true;
      const command = item.task.kind === 'command';
      /* A command that wakes a new conversation each time says what becomes of those as well. */
      const theirs = temp ? ` ${TEMP_GONE_TEXT}` : starts ? ` ${ARCHIVED_TEXT}` : '';
      const pick = await vscode.window.showWarningMessage(`Delete the scheduled task ${name}?`, { modal: true,
        detail: command ? `${COMMAND_DELETE_TEXT}${theirs}${item.running === true ? ` ${COMMAND_RUNNING_TEXT}` : ''}`
          : temp ? TEMP_DELETE_TEXT : starts ? `It stops running. ${ARCHIVED_TEXT}`
            : 'It stops running. Its conversation stays as it is.' }, yes);
      if (pick !== yes) return;
      r = await ask().remove(item.task.id);
    } else if (a === 'run') r = await ask().runNow(item.task.id);
    else if (a === 'stop') r = await ask().stopRun(item.task.id);
    else if (a === 'pause') r = await ask().pause(item.task.id);
    else if (a === 'resume') {
      /* A task whose new conversation ran with more unasked than its runs found before runs so again once resumed. */
      const st = item.state || {};
      if (item.task.target && item.task.target.kind === 'new' && st.pausedReason === 'permission-widened') {
        const yes = 'Resume';
        const pick = await vscode.window.showWarningMessage(`Resume ${name}?`, { modal: true, detail: `Its last new conversation started with more allowed without asking than before. ${item.task.kind === 'command' ? WAKE_NEW_UNASKED_TEXT : UNASKED_TEXT}` }, yes);
        if (pick !== yes) return;
        const u = await ask().update(item.task.id, item.task.revision, { permission: { recorded: '', unasked: true } });
        if (u && u.refused) { noticeTime.warning(vscode, `${name} was not resumed: ${require('./words').reasonText(u.refused)}.`); await refresh(); return; }
      }
      r = await ask().resume(item.task.id);
    }
    else return;
    const failed = !r ? 'no answer' : r.refused ? require('./words').reasonText(r.refused) : r.gone ? 'the background process is not running'
      : r.unsupported ? 'the background process runs an earlier build of Agent Tower' : r.failed || '';
    if (failed) noticeTime.warning(vscode, `${name} was not ${{ remove: 'deleted', run: 'run', pause: 'paused', resume: 'resumed', stop: 'stopped' }[a]}: ${failed}.`);
    await refresh();
  }

  /* ── A command task's approval ── */
  /* What its approval shows, by task: { revision, again, view }, read from the host (schedules.commandView) for each
     command task that waits for approval, for its card and its dialog. */
  const commandViews = new Map();
  const viewing = new Set();
  function readViews() {
    if (!list || !Array.isArray(list.tasks)) return;
    const waiting = new Set();
    for (const x of list.tasks) {
      const t = x && x.task;
      if (!t || t.kind !== 'command' || !pagePart.waitsForApproval(t, x.state)) continue;
      waiting.add(t.id);
      const had = commandViews.get(t.id);
      const again = !!(t.approval && t.approval.again === true);
      if ((had && had.revision === t.revision && had.again === again) || viewing.has(t.id)) continue;
      viewing.add(t.id);
      Promise.resolve(ask().commandView(t.id)).then((v) => {
        if (v && v.id === t.id) { commandViews.set(t.id, { revision: v.revision, again: v.again === true, view: v }); tellPages(); }
      }).catch(() => {}).finally(() => viewing.delete(t.id));
    }
    for (const id of [...commandViews.keys()]) if (!waiting.has(id)) commandViews.delete(id);
  }
  /* What the window showed of command task `id` at `revision`, for its approval: { command, fingerprint }, or null. */
  const shownOf = (id, revision) => {
    const v = (commandViews.get(id) || {}).view;
    if (!v || v.revision !== revision || v.error) return null;
    return Object.assign({ command: v.hash }, v.key ? { fingerprint: v.key } : {});
  };
  /* Text a command's approval opens, read-only: its script, or what changed in it. */
  const texts = new Map();
  let provider = null;
  const SCHEME = 'agent-tower-approval';
  async function openText(name, text, language) {
    try {
      if (!provider && vscode.workspace && typeof vscode.workspace.registerTextDocumentContentProvider === 'function') {
        provider = vscode.workspace.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: (uri) => texts.get(uri.toString()) || '' });
      }
      if (provider && vscode.Uri && typeof vscode.Uri.from === 'function') {
        const uri = vscode.Uri.from({ scheme: SCHEME, path: `/${name}`, query: crypto.randomBytes(4).toString('hex') });
        texts.set(uri.toString(), text);
        const doc = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(doc, { preview: true });
        return;
      }
      const doc = await vscode.workspace.openTextDocument(Object.assign({ content: text }, language ? { language } : {}));
      await vscode.window.showTextDocument(doc, { preview: true });
    } catch (e) { say(`scheduled tasks: opening ${name}: ${(e && e.message) || e}`); }
  }

  /* What the approval dialog says a task does: where it sends (view.js targetText), and for a task that starts a new
     conversation each time what those run with and may run without asking (newRunText), its times, when it expires,
     the conversation that asked for it (askerText) and its prompt; first, apart from the rest, that its new
     conversations run every tool without asking, where they do (unaskedWarning). Its times and its end are in the
     words, the time zone and the field names of the card over a chat page's message box (page.js askOf). */
  function approvalText(item, facts) {
    const t = item.task || {};
    const tz = String(t.tz || '') || 'UTC';
    const when = pagePart.whenText(t.schedule, tz, now());
    const k = t.createdBy && typeof t.createdBy.key === 'string' ? t.createdBy.key : '', i = k.indexOf(':');
    const by = viewPart.askerText(t, i > 0 ? titleOf({ engine: k.slice(0, i), sessionId: k.slice(i + 1) }).title : '');
    const expires = Number(t.expiresAt) > 0 ? require('./words').timeText(Number(t.expiresAt), tz, now()) : 'Never';
    const fresh = !!t.target && t.target.kind === 'new';
    const run = fresh ? viewPart.newRunText(t) : null;
    const warning = viewPart.unaskedWarning(t);
    const to = [`${facts ? 'Its result goes to' : 'Sends to'}: ${t.target ? targetName(t.target) : 'a conversation'}`, ...(run ? [`Runs with: ${run.runsWith}`, `Allowed without asking: ${run.allowed}`] : []),
      `When: ${when}`];
    const rest = [`Expires: ${expires}`, `Asked for by: ${by}`];
    const message = ['', facts ? 'Message before the result:' : 'Prompt:', String(t.prompt || '')];
    if (!facts) return [...(warning ? [warning, ''] : []), ...to, ...rest, ...message].join('\n');
    /* A command task, in the order its approval is decided on, as the dialog keeps only its first lines
       (src/long-dialog.js): what changed since the files were approved, which a dialog asking again asks about; what
       runs and where; where its result goes and when; its time limit and condition; then its files, the rest and the
       notes. */
    const p = approvalPart.dialogParts(facts);
    return [...(warning ? [warning, ''] : []), ...(p.changes.length ? [...p.changes, ''] : []), ...p.runs, ...to, ...p.limits,
      ...(p.files.length ? ['', ...p.files] : []), '', ...rest, '', ...p.notes, ...message].join('\n');
  }
  /* The approval of a command task: the dialog shows what the host's command view says now, with its script and what
     changed in it to open, and the approval names what it showed. */
  async function decideCommand(item, name) {
    const t = item.task;
    for (let tries = 0; tries < 3; tries++) {
      const v = await ask().commandView(t.id);
      if (!v || !v.id) {
        noticeTime.warning(vscode, `${name} was not approved: ${v && v.refused ? require('./words').reasonText(v.refused) : v && v.gone ? 'the background process is not running' : v && v.unsupported ? 'the background process runs an earlier build of Agent Tower' : (v && v.failed) || 'no answer'}.`);
        return;
      }
      commandViews.set(t.id, { revision: v.revision, again: v.again === true, view: v });
      const facts = approvalPart.factsOf(t, v, { platform });
      if (facts.error) { noticeTime.warning(vscode, `${name} cannot be approved now: ${require('./words').reasonText(facts.error)}.`); return; }
      const extra = [...(facts.script ? ['Show Script'] : []), ...(facts.changes.length ? ['Show Changes'] : [])];
      const title = facts.again ? `Approve the scheduled task ${name} again? Its script changed.` : `Approve the scheduled task ${name}?`;
      /* Its whole text, kept to what fits on the screen, opens with Show Details (src/long-dialog.js). */
      const pick = await longDialog.ask(vscode, { message: title, detail: approvalText(item, facts), buttons: ['Approve', ...extra] });
      if (pick === 'Show Script') { await openText(require('path').basename(String((v.program && v.program.script) || 'script')), facts.script); continue; }
      if (pick === 'Show Changes') { await openText('changes.diff', facts.changes.join('\n'), 'diff'); continue; }
      if (pick !== 'Approve') return;
      const r = await ask().approve(t.id, t.revision, Object.assign({ command: v.hash }, v.key ? { fingerprint: v.key } : {}));
      if (r && Number.isInteger(r.conflict) && r.conflict === t.revision) { noticeTime.info(vscode, `${name}: its files changed while you looked at them; here they are again.`); continue; }
      const failed = !r ? 'no answer' : r.conflict !== undefined ? 'it changed after the list was read; look at it again'
        : r.refused ? require('./words').reasonText(r.refused) : r.gone ? 'the background process is not running'
          : r.unsupported ? 'the background process runs an earlier build of Agent Tower' : r.failed || '';
      if (failed) noticeTime.warning(vscode, `${name} was not approved: ${failed}.`);
      return;
    }
  }
  async function decide(item, approve) {
    const name = require('./words').labelOf(item.task.name, item.number);
    if (approve && item.task.kind === 'command') { await decideCommand(item, name); await refresh(); return; }
    const yes = approve ? 'Approve' : 'Reject';
    /* A task whose new conversations run every tool without asking is approved from a warning, which says so first. */
    const kind = approve && viewPart.unaskedWarning(item.task) ? 'warning' : 'info';
    /* The prompt can be of any length: the dialog keeps what fits on the screen, and Show Details opens the rest
       (src/long-dialog.js). */
    const pick = approve
      ? await longDialog.ask(vscode, { kind, message: `Approve the scheduled task ${name}?`, detail: approvalText(item), buttons: [yes] })
      : await vscode.window.showWarningMessage(`Reject the scheduled task ${name}?`, { modal: true, detail: 'It will not run. The conversation that asked for it is not told.' }, yes);
    if (pick !== yes) return;
    const r = await (approve ? ask().approve(item.task.id, item.task.revision) : ask().reject(item.task.id, item.task.revision));
    const failed = !r ? 'no answer' : r.conflict !== undefined ? 'it changed after the list was read; look at it again'
      : r.refused ? require('./words').reasonText(r.refused) : r.gone ? 'the background process is not running'
        : r.unsupported ? 'the background process runs an earlier build of Agent Tower' : r.failed || '';
    if (failed) noticeTime.warning(vscode, `${name} was not ${approve ? 'approved' : 'rejected'}: ${failed}.`);
    await refresh();
  }

  /* ── Commands ── */
  const offNotice = () => noticeTime.info(vscode, `Scheduled tasks are off. Turn on ${SETTING} to use them.`);
  /* open(), which opens a form: while the form offers new conversations, once the agents' programs are looked for again
     (deps.lookForAgents), so that its agents leave out one not installed and have one installed since the last look, and
     a promise of when it opened is returned; otherwise at once. */
  const afterLook = (open) => {
    if (!newOn() || typeof deps.lookForAgents !== 'function') { open(); return undefined; }
    return Promise.resolve().then(() => deps.lookForAgents()).catch(() => { /* the form opens with what is known */ }).then(() => { open(); return undefined; });
  };
  /* What the form offers (Type among it) follows the host's list, so a form asked for before this window has read the
     list opens once it has, this window's link connected first to a host that runs and has not been reached yet. */
  const listFirst = (open) => (list || closed ? open() : Promise.resolve(refresh())
    .then(async () => { if (!list && !closed && await ask().running()) await refresh(); }).catch(() => {}).then(() => open()));
  function newTask() {
    if (!on()) return offNotice();
    if (!trusted()) return noticeTime.info(vscode, 'Trust this workspace to make a scheduled task.');
    return listFirst(() => afterLook(() => forms.open(null)));
  }
  async function pauseAll() {
    if (!on()) return offNotice();
    if (!trusted()) return noticeTime.info(vscode, 'Trust this workspace to pause the scheduled tasks.');
    const r = await ask().pauseAll();
    if (r && Number.isInteger(r.paused)) {
      noticeTime.info(vscode, r.paused === 1 ? 'Paused 1 scheduled task. Resume All at the top of the Scheduled tasks view runs it again.'
        : r.paused ? `Paused ${r.paused} scheduled tasks. Resume All at the top of the Scheduled tasks view runs them again.` : 'No scheduled task was active.');
    }
    else noticeTime.warning(vscode, `The scheduled tasks were not paused: ${whyNot(r)}.`);
    await refresh();
    return r;
  }
  /* Resume All: the tasks the last Pause All paused that are still paused so (the host's schedules.resumeAll). */
  async function resumeAll() {
    if (!on()) return offNotice();
    if (!trusted()) return noticeTime.info(vscode, 'Trust this workspace to resume the scheduled tasks.');
    const r = await ask().resumeAll();
    if (r && Number.isInteger(r.resumed)) {
      noticeTime.info(vscode, r.resumed === 1 ? 'Resumed 1 scheduled task.' : r.resumed ? `Resumed ${r.resumed} scheduled tasks.` : 'No task the last Pause All paused is still paused.');
    }
    else noticeTime.warning(vscode, `The scheduled tasks were not resumed: ${whyNot(r)}.`);
    await refresh();
    return r;
  }
  /* Why a request of Pause All or Resume All was not done, from the client's answer. */
  const whyNot = (r) => (r && r.gone ? 'the background process is not running' : r && r.unsupported ? 'the background process runs an earlier build of Agent Tower' : (r && r.failed) || 'no answer');
  const show = () => (on() ? showView() : offNotice());

  /* ── The chat pages ── */
  const pageOf = (key) => pagePart.pageOf(on() ? list : null, key, { on: on(), now: now(), machine, trusted: trusted(), background: background(), host, titleOf,
    readerZone: readerZone(), lang: lang(), views: (id) => (commandViews.get(id) || {}).view || null, platform });
  const ANSWERED = Object.freeze({ approve: 'approved', reject: 'rejected' });
  async function pageAct(id, action, revision) {
    if (closed || !on() || typeof id !== 'string' || !itemOf(id)) return false;
    const name = require('./words').labelOf(itemOf(id).task.name, itemOf(id).number);
    if (Object.prototype.hasOwnProperty.call(ANSWERED, action)) {
      if (!Number.isInteger(revision)) return false;
      if (!trusted()) { noticeTime.info(vscode, 'Trust this workspace to approve or reject a scheduled task.'); return false; }
      /* A command task's card shows what the host's command view said; its approval names that. */
      const command = action === 'approve' && itemOf(id).task.kind === 'command';
      const shown = command ? shownOf(id, revision) : null;
      if (command && !shown) { noticeTime.warning(vscode, `${name} was not approved: its command and files have not been read yet; look at its card again.`); readViews(); return false; }
      const r = await (command ? ask().approve(id, revision, shown) : ask()[action](id, revision));
      if (command && r && r.conflict !== undefined) commandViews.delete(id);
      const done = !!r && !!r.state && typeof r.state === 'object';
      if (!done) {
        const why = !r ? 'no answer' : Number.isInteger(r.conflict) ? 'it changed after its card was drawn; look at its card again'
          : r.refused ? require('./words').reasonText(r.refused) : r.gone ? 'the background process is not running'
            : r.unsupported ? 'the background process runs an earlier build of Agent Tower' : r.failed || 'no answer';
        noticeTime.warning(vscode, `${name} was not ${ANSWERED[action]}: ${why}.`);
      }
      await refresh();
      return done;
    }
    if (!['run', 'pause', 'resume', 'edit', 'remove'].includes(action) || !trusted()) return false;
    await act({ type: 'act', act: action, id });
    return true;
  }
  /* The form for a new task, the conversation of `key` chosen when the form offers it. */
  function scheduleFor(key) {
    const k = typeof key === 'string' ? key : '';
    const at = k.indexOf(':');
    const engine = at > 0 ? k.slice(0, at) : '', sessionId = at > 0 ? k.slice(at + 1) : '';
    if (!engine || !sessionId) return undefined;
    if (!on()) return offNotice();
    if (!trusted()) return noticeTime.info(vscode, 'Trust this workspace to make a scheduled task.');
    return listFirst(() => afterLook(() => {
      const choice = formPart.choicesOf(allRows(), { folders: folders(), engineOf, platform }).find((c) => c.engine === engine && c.sessionId === sessionId);
      forms.open(null, { target: choice ? choice.key : '' });
    }));
  }
  const page = Object.freeze({
    of: pageOf, act: pageAct, schedule: scheduleFor, targets: () => alarms.keys(),
    onDidChange(fn) {
      if (typeof fn !== 'function') return { dispose() {} };
      pageHeard.add(fn);
      return { dispose: () => { pageHeard.delete(fn); } };
    },
  });

  /* ── The setting ── */
  const changes = vscode.workspace.onDidChangeConfiguration((e) => {
    if ((e.affectsConfiguration(NEW_SETTING) || e.affectsConfiguration(TEMP_SETTING) || e.affectsConfiguration(REMOVE_SETTING) || e.affectsConfiguration(CMD_SETTING)) && !e.affectsConfiguration(SETTING)) { writeEnabled(); refresh(); return; }
    if (e.affectsConfiguration(SETTING)) {
      writeEnabled(true);
      if (on()) { told = false; ask(); refresh(); tellPages(); } else { stop(); forms.dispose(); paint(); }
    } else if (e.affectsConfiguration('agentTower.chat.runInBackground')) {
      /* The list is read again with the file just written: the one read while it was off says no task runs, which the
         view's line over the list would go on saying until the host's next pass. */
      writeEnabled();
      if (on()) refresh(); else paint();
    }
  });
  /* While the view is hidden the list is read only until a host has answered once and the summary has been looked at:
     a host that starts after the window (a conversation starts it) is reached then, and the summary still comes. */
  let timer = setInterval(() => { if (view.visible() || host.state !== 'ok' || !told) refresh(); }, Number.isFinite(deps.pollMs) ? deps.pollMs : POLL_MS);
  if (typeof timer.unref === 'function') timer.unref();
  writeEnabled();
  if (on()) { ask(); ask().running().then(() => refresh()); }

  return {
    newTask, show, pauseAll, resumeAll, refresh, act, model, view, forms, reviewEntry, entry: () => entry, page, alarms, approvals,
    dispose() {
      closed = true;
      pageHeard.clear();
      alarmHeard.clear();
      approvalHeard.clear();
      approvalCount = 0;
      alarmKeys = Object.freeze([]);
      clearInterval(timer); timer = 0;
      try { changes.dispose(); } catch (_) { /* gone */ }
      if (rowsSub) { try { rowsSub.dispose(); } catch (_) { /* gone */ } }
      if (focusSub) { try { focusSub.dispose(); } catch (_) { /* gone */ } }
      stop();
      forms.dispose();
      view.dispose();
    },
  };
}

/* The reader's zone: the one the chat pages last wrote for the work plan's hooks (client-time-zone.json, SPEC), else the
   one this window's pages reported (src/views.js ZONE_KEY). */
function readerZoneOf({ file = path.join(require('../../chat/src/paths').plansDir(), 'client-time-zone.json'), memo = null, key = 'agentTower.timeZone' } = {}) {
  try { const v = JSON.parse(require('fs').readFileSync(file, 'utf8')); if (v && typeof v.timeZone === 'string' && v.timeZone) return v.timeZone; } catch (_) { /* not written yet */ }
  try { const z = memo && memo.get(key, ''); return typeof z === 'string' ? z : ''; } catch (_) { return ''; }
}

module.exports = { create, unaskedAsk, readerZoneOf, askTextOf, entryNeeded, SETTING, NEW_SETTING, CMD_SETTING, COMMAND_DELETE_TEXT, COMMAND_RUNNING_TEXT, TEMP_SETTING, TEMP_DELETE_TEXT, REMOVE_SETTING, UNASKED_TEXT, WAKE_UNASKED_TEXT, WAKE_NEW_UNASKED_TEXT, POLL_MS, CONSENT_KEY, LAUNCHER_SEEN_KEY, FOLDED_KEY, ALLOW, ONLY_OPEN, ASK_TEXT, ASK_TEXTS };
