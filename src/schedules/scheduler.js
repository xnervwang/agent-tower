// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The core of the scheduled tasks, which the conversation host runs (src/agent-host/schedules.js): which runs are due,
 * the queue they wait in, their claims, records and states, and the requests that change the tasks. The files are
 * store.js's and the times time.js's; what a run does is the `dispatch` it is given.
 *
 * A pass looks at every task of this machine that this build understands (format.js: of a format it reads, naming no need
 * it does not know) and whose target is an existing
 * conversation, or a new one in a folder, of an agent this build knows (src/engines/registry.js); tasks of another
 * machine, of a newer format or of an agent not known here are shown and left alone: never run, changed or removed
 * here, and never handed to another agent in its place. A request that names an agent not known here is refused. A
 * task that starts a new conversation each time (target kind 'new') runs only while the windows' switch for those is
 * on as well (enabled.json newConversations, agentTower.chat.scheduledNewConversations); while it is off such a task is
 * listed and not run, as by the builds before such tasks ran, and Run now refuses it (new-off). A pass runs at each
 * task's next run time and at least every LIMITS.tickMs, and after every request.
 *
 * Whether a task runs while VS Code is closed (`whenClosed`) follows what its agent can do with no window open
 * (registry.js): continue one of its conversations (resumesWithoutWindow) for a task that sends to one, start a new one
 * (startsWithoutWindow) for a task that starts one. A new task runs so unless told otherwise where the host can, and
 * not where it cannot; a request that asks for it there is refused (closed-unsupported), and a task whose target
 * changes to one the host cannot reach so is set not to. A task set to run so all the same (one kept from before)
 * neither holds the host nor wants the system's entry.
 *
 * Slots and runs. Each time a task's schedule names is a slot (time.js); its run is due at the slot plus the task's
 * offset, and is known by `<id>-<slot>`, so that a slot is run once: one that already has a record is not run again,
 * as when the clocks go back. A slot due while the host runs is run then; slots that went by while it did not run (the
 * machine off or asleep, the host stopped) are caught up once a pass finds them more than LIMITS.lateMs late: only the
 * latest of them, only if it is no older than LIMITS.catchUpMs and the task's catchUp is not false, else it is recorded
 * as discarded; either record counts the earlier ones it stands for in `missed`. Slots that pass while the windows'
 * switch is off (enabled.json, or agentTower.chat.runInBackground off) go by unrun, as those of a paused task do, and
 * are not caught up later.
 *
 * The queue. A due run waits until fewer than LIMITS.concurrent runs are under way and no run for the same target
 * conversation is, the earliest slot first; one that has waited LIMITS.queueMs is skipped (queue-timeout). A slot that
 * comes while the task's previous run is queued or under way is skipped (busy-slot). Skipped and discarded slots are
 * done with: they are not caught up.
 *
 * A run. It claims the task (store.js claim; another holder of this machine whose process is gone, or any holder whose
 * heartbeat is older than LIMITS.staleMs, is taken over, as src/engines/codex/wakeup.js claim() does), reads the slot's
 * records again (another host may have run it meanwhile), writes the record with dispatchedAt and outcome dispatched,
 * and only then calls dispatch(task, run, context): at most once, so a host that stops after that leaves the record
 * dispatched, which the next host marks unknown. dispatch's answer, or timeout after the task's maxRunMinutes, is
 * written to the record, then to the state, then the claim is let go. The holder rewrites the claim's heartbeatAt every
 * LIMITS.heartbeatMs while the run is under way.
 *
 * States. A one-time task is done once its slot's run went (RAN: done, failed, timeout, unknown), missed when its slot
 * was skipped or discarded for any other reason, expired when its expiresAt came first; a task of any kind is expired
 * from its expiresAt on. The same class of failure LIMITS.failuresToPause times in a row (the reason's first word for a
 * failure; timeout; waiting-approval) pauses it with pausedReason `failures: <class>`; a done run starts the count
 * again. A run whose reason starts with one of PAUSE_AT_ONCE pauses its task at once with that word, a one-time task as
 * well (the user has something to look at); so does the target conversation of a task that sends a prompt when
 * targetGone() says it is gone. A one-time
 * task paused so is given its slot again when the user resumes it (the state's `retrySlot`): it runs at its time, or,
 * that time gone, is caught up or discarded as a slot missed while no host ran; one whose run went already is done.
 *
 * Pause All (pauseAll()) pauses every active task of this machine as each one's Pause does, and marks each in its state
 * as its own (`pausedAll`, when it ran), taking the mark off the tasks an earlier Pause All paused; a task's own Pause or
 * Resume takes it off too. Resume All (resumeAll()) resumes, as each one's Resume does, the tasks that have the mark and
 * are still paused by the user: not one paused on its own row, nor one the scheduler paused by itself, nor one an
 * earlier Pause All paused that the last one found paused already. The mark is in the state's file, so a host made
 * again knows it; schedules.list tells the user's windows how many tasks have it (`pausedAll`).
 *
 * Run now on a one-time task, active or paused by the user, is its one run: the state keeps that run's slot
 * (`runNowSlot`) in place of its time, so its time starts no run, and that run ends it as a run at its time would (`once`
 * on the queued run). A host that stopped with it sent leaves it done; one whose record a host never wrote runs it
 * again as a slot missed while no host ran. Resumed, a one-time task whose run now went is done; one whose run now did
 * not go, nor waits, has its time again, as does one whose behavior is changed before its run now went. Run now on a
 * repeating task is one run more, its next time and state as they were, its outcome counted toward the failures in a
 * row as any run's.
 *
 * A one-time task done or missed (REMOVED_AFTER) keeps the time it became so (the state's `endedAt`; one an earlier
 * build left without it is given its last run's time, else its last change's) and is removed as many days after that
 * as the windows write to enabled.json (removeOneTimeAfterDays, agentTower.chat.scheduledTasksRemoveOneTimeAfterDays; 0
 * keeps them): by remove(), as the user's Delete is, so its state and its run records go and the windows are told, but
 * with the conversations it started left as they are rather than archived. Only while the switch is on, and not while a run
 * of it waits or is under way; a pass runs when the soonest of them is due. A task paused, waiting for approval,
 * expired or cancelled is not removed so, nor a repeating one. schedules.list gives each such task's `removeAt`, and the
 * days, while the switch is on.
 *
 * A task that starts a new conversation each time: its run is told (run.previousKey) the conversation the task's
 * latest run started, for it to be skipped while that one still runs, and hands the conversation it starts as soon as
 * it has one (run.onConversation(key)), which goes into the run's record while it is still dispatched, so that a host
 * that stops then leaves the record unknown with the conversation named. Of the conversations its runs started, those
 * of the latest KEEP_NEW runs are kept; each one older is handed once to deps.onRetire(task, keys), to be archived, and
 * its record marked `retired`. The user's delete of such a task hands every conversation of it not handed yet, and so
 * does a model's delete of one its conversation made; a model's delete that only stops the task hands none. A task
 * whose new conversations are temporary (target
 * `temporary`, only of an agent that can delete its conversations, registry.js deletes; else temporary-unsupported; a
 * program too old to delete them fails a run instead, src/agent-host/schedule-dispatch.js)
 * hands none at all: its conversations are deleted, not archived (src/agent-host/schedule-temps.js).
 *
 * Who changes a task: requests are made `by` the user (the windows) or by a model ({ kind: 'model', key, title?,
 * permission?, trust?, unasked? }, `key` the host key of the conversation the host found made the request, `title` that
 * conversation's title, and `permission` and `trust` what the host found for the task's target: the permission mode and
 * the folder's trust of the conversation it sends to, or, for one that starts a new conversation, the mode those may not
 * run more unasked than and the trust of their folder; `unasked` true where those new conversations would run every
 * tool without asking, which the task keeps (permission.unasked) for the user's approval of it to say so). A model's new task, and its change to a task's behavior, wait
 * for the user's approval of that revision (approval.revision); the user's own changes are approved as made. A model's
 * task sends to any conversation of this machine, or starts a new one each time, as the user's may: which conversation
 * and which folder the host checked before it asked (src/agent-host/schedule-requests.js), and one that starts new
 * conversations is refused while the windows' switch for those is off (new-off). A model's task keeps the title of
 * the conversation that asked (createdBy.title), for the windows to name it while their lists do not. A model's change
 * of a task's target takes `permission` and `trust` as its new task does. A model is held to more (MODEL_LIMITS),
 * counted by the conversation that asked, whatever its tasks send to: they run at most every minMinutes; a conversation
 * has at most perConversation of its own that may still run (any but those ended, cancelled or stopped at its request);
 * one has no end unless it names an instant still to come, and its change may take the end away (expiresAt null);
 * USERS_ONLY are the user's fields, which the host fills in for it. A model lists, changes and deletes only the tasks
 * its conversation made or that send to it, and to it any other task is not there.
 * Its delete of a task its conversation made removes the task as the user's Delete does. Its delete of one that only
 * sends to it (as one the user made does) stops it instead: an active or waiting task is paused (pausedReason `model`),
 * its state's `ask` ({ by, at, from }: the conversation that asked, when, and the status it had) saying that the user is
 * to be asked whether to delete it or keep it, and deps.onAsk(id) is told; asks() lists those no window has shown yet
 * (asked(id, at) marks one shown), and keep() puts such a task back as resume() does, running if it is approved and
 * waiting for approval if not. A task in any other state is left as it is, and nothing is asked.
 *
 * The system's entry that starts the host while no window is open is wanted (wantsEntry(), onWant) while the windows'
 * switch is on and a task of this machine is active, approved and set to run with VS Code closed, of an agent the host
 * can continue with no window. Such a task holds the host (holdsHost(), onHold) as well, unless the user chose to run the
 * tasks only while VS Code is open (enabled.json autostart false); a run waiting or under way holds it. Nothing runs while
 * blocked() names a reason (the extension uninstalled, src/agent-host/schedules.js), as while the switch is off; Run now
 * of any kind of task is then refused with that reason, or with the switch (off), not with the switch of its kind.
 * notePermission(id, revision, mode) keeps the permission mode a run found for a task made while it could not be read.
 * history({ id, page, anchor }) reads a page of a task's whole history (store.js history), the user's to read for any
 * task listed here, one this host leaves alone included. retitle({ id, title }) keeps `title` as the title of the
 * conversation a task sends to (target.title), when it was renamed: shown only, so the task keeps its revision and
 * its approval, and a form opened on it before saves as it would have.
 *
 * Numbers. Each task has a number (`number`), a positive whole number for the user to know it by in the view and to
 * name it to a model, which every list and message that names the task shows; its id stays what everything else goes
 * by. A new task takes the least number no task in the store holds, another machine's included, so that the number of a
 * task deleted (by the user's Delete, or a one-time task removed days after it ran) goes to the next new one. Only this
 * host gives numbers, in a request or a pass, each made whole before the next begins. A task that holds none (one an
 * earlier build made, which knows no numbers; it keeps a number it finds, as it writes a task back whole) is given the
 * least number free at the next pass or list, those that hold none in the order they were made (createdAt, then id), a
 * number already held left as it is. Two tasks of one number (two hosts that made one at once, on two machines that share
 * the store) are told apart the same way: the one made first keeps it, and the later, once a host that may change it
 * looks, takes the least free; until then the lists give the later none. A task this host leaves alone (another
 * machine's, a newer format's, an agent's not known here) is never numbered here: its own host numbers it. Giving a
 * number is no change of the task's: its revision, its approval and its change time stay as they are.
 *
 * A task that runs a command (kind 'command', src/agent-host/schedule-commands.js) runs while the windows' switch for
 * those is on too (enabled.json commands, agentTower.chat.scheduledCommands; off, they are listed and not run, a run
 * under way stopped). Its command needs no window and no agent, so it holds the host and wants the system's entry as a
 * task that can run with VS Code closed does. Its run does not take a target conversation's place: at most
 * LIMITS.commands commands run at once, apart from LIMITS.concurrent, which counts the turns of the conversations. Its
 * run is handed to deps.commands.run(task, run) rather than to dispatch, with run.owner, the claim's owner, for it to
 * add to, and no time limit of the core's: the keeper keeps the command's own (command.timeoutMinutes). A run that
 * another host took on meanwhile ({ lost }) writes nothing here. A slot that comes while its last run's command still
 * runs is skipped (command-busy), the slots skipped so in a row counted on one record (command.count). Its failures in
 * a row are counted by kind for the kinds that say the command could not do its work (timeout, cannot-start,
 * env-failed, not-found, the same signal); an exit code other than 0 is the command's answer, which is not counted
 * and starts the count again, as a done run does; a run stopped on purpose (stopped) leaves the count as it was. At
 * start, a claim an earlier host left under way is handed to deps.commands.adopt(task, owner, ours) rather than taken
 * over, and counts toward LIMITS.commands before any run starts. stopRun(id, reason) and stopCommands(reason) ask the
 * keepers to stop; a task removed while its command runs keeps its claim folder, marked deleted.json, for its keeper to
 * end in (schedule-commands.js sweep). Only the user makes command tasks; a model cannot ask for one yet.
 *
 * A command task wakes no conversation (target { kind: 'none' }), an existing one (target { kind: 'conversation' },
 * needs 'wake-conversation'), or a new one it starts for the result (target { kind: 'new' }, needs 'wake-new', only
 * while those run, as for a task that sends a prompt) when its run ends as `wake.when` says: `failure` when it did not succeed, `output` when it
 * printed something (command.news) or did not run its course (an exit code other than 0 is then only recorded, the run
 * done), `always` every time; a run that was stopped wakes nobody. A failure whose result (wake-message.js resultKeyOf)
 * woke the conversation LIMITS.wakeRepeats times in a row is not sent again (`suppressed`, state.wakeRepeat) until the
 * result changes or a run succeeds without waking it. A wake is kept in its run's record (`wake`): the message's fixed
 * part made at once (wake.payload, wake-message.js payloadOf, which later changes of the task do not change), then its
 * state: queued, handing (written just before the message is handed over, so that it goes at most once), sent, pending
 * (its conversation could not take it yet), held (the task paused or waiting for approval), merged (sent within a later
 * run's message), suppressed, given-up. A wake is sent by dispatch(task, run) as a prompt run's message is, with
 * run.wake true (it does not wait for a turn to end: a conversation in a turn makes it pending and frees its place), as
 * one of the LIMITS.concurrent turns and never while another run or wake for that conversation is under way. The
 * pending wakes of a task that go to the same conversation with the same note go as one message (wake-message.js
 * messageOf), the newest sent and the others merged into it; one not sent LIMITS.wakeExpiryMs after it was made is
 * given up once an attempt fails. A conversation in a turn, or waiting for the user, is tried again once its turn ends
 * (deps.onIdle(key, fn)); one another process has open, a host that cannot reach it, or a failure of the host's own, after
 * LIMITS.wakeRetryMs; one that needs a window when a window connects (wakeWindows()) as well. A target that is gone, as
 * targetGone() says just before a wake to an existing conversation is handed to the dispatch, or as the dispatch answers
 * (target-gone), gives up every wake of the task, which goes on running its command at its times: whether the
 * conversation is there is not looked at before a command runs. A mode wider than the task's, or a folder changed or not
 * trusted, holds them and pauses it. A wake to a new conversation starts one only to send it, and is held back, pending, while the
 * conversation the task's latest wake started still runs (previous-running), tried again once that one's turn has ended;
 * the conversation it starts goes into the newest run's record (conversationKey) as a prompt task's run's does, and into
 * the task's state (state.wakeStarted, newest last, at most WAKE_STARTED_MAX), which still names it once its record has
 * gone to the history: of those the latest KEEP_NEW are kept and older ones archived, every one when the user deletes
 * the task, and a temporary one is the keeper's. Failures of the host's own and
 * failed turns of the conversation are counted apart (state.wakeFailures), the
 * same class LIMITS.failuresToPause times in a row pausing the task with `failures: wake <class>`. While a task has
 * wakes to send its state says how many (state.wakePending { count, since, why }); a one-time task is not removed then,
 * and counts the days to its removal from when the last went. A wake that can go with no window holds the host.
 *
 * deps: store (store.js), now(), timers { setTimeout, clearTimeout }, dispatch, commands, context (dispatch's third argument),
 * targetGone(task) (a promise of true, false, or null when that cannot be told), machine, machineLabel, alive(pid,
 * procStart), pid, emit(id), onHold(holding), onWant(wanted), blocked() ('' or why nothing runs), onRetire(task, keys)
 * (the conversations of a task that starts new ones to archive), onRemoved(task, { archive, why }) (a task removed, by
 * the user's Delete or as a one-time task days after it ran), onRun(task, doc) (a command task's run ended or was skipped,
 * or its wake was given up), onIdle(key, fn) (calls fn once conversation `key`'s turn has ended and settled), log(line),
 * limits (to override LIMITS).
 *
 * No editor API here.
 */
const crypto = require('crypto');
const path = require('path');
const time = require('./time');
const { tooNew, unknownNeeds } = require('./format');
const registry = require('../engines/registry');

/* Whether `engine` is an agent this build knows, and whether the host can, with no window, do what a task of `target`
   does with its agent: continue its conversation, or start a new one. */
const knownAgent = (engine) => registry.isEngine(engine);
const startsNew = (target) => !!target && target.kind === 'new';
/* A task that runs a command. */
const isCommand = (task) => !!task && typeof task === 'object' && task.kind === 'command';
const closedOk = (target) => {
  const d = registry.byId(String((target && target.engine) || ''));
  return !!d && (startsNew(target) ? d.startsWithoutWindow : d.resumesWithoutWindow) === true;
};
/* A command task that wakes an existing conversation, and when it does; '' for none. */
const WAKE_WHEN = Object.freeze(['failure', 'output', 'always']);
const wakesConversation = (task) => isCommand(task) && !!task.target && task.target.kind === 'conversation';
/* One that wakes a conversation, existing or new. */
const wakesAgent = (task) => isCommand(task) && !!task.target && (task.target.kind === 'conversation' || task.target.kind === 'new');
const wakeWhenOf = (task) => (wakesAgent(task) && task.wake && WAKE_WHEN.includes(task.wake.when) ? task.wake.when : '');
/* The wake states of a message that may still go, and of one that waits for its turn to be tried. */
const WAKE_OPEN = Object.freeze(['queued', 'handing', 'pending', 'held']);
const WAKE_WAITING = Object.freeze(['queued', 'pending', 'held']);
/* The longest a command task's message before the result is. */
const NOTE_MAX = 20000;
/* Why a wake waits, by the dispatch's reason: a turn, the user, another process, a window. Others are the host's own
   failures, counted. */
const WAKE_LATER = Object.freeze(['turn-running', 'waiting-approval', 'target-busy-elsewhere', 'no-window', 'previous-running', 'host-stopped', 'busy']);
/* Whether task `task` can run while VS Code is closed: a command always can, whatever it wakes. */
const closedOkTask = (task) => isCommand(task) || closedOk(task && task.target);
/* Why a task of `target` cannot run while VS Code is closed. */
const closedWhy = (target) => `closed-unsupported: ${registry.labelOf(String((target && target.engine) || '')) || 'its agent'} cannot ${startsNew(target) ? 'start' : 'continue'} a conversation while no VS Code window is open, so its tasks run only while VS Code is open`;
/* How many of the latest runs of a task that starts a new conversation keep theirs; the most of the conversations
   its command's wakes started a command task's state names. */
const KEEP_NEW = 20;
const WAKE_STARTED_MAX = 200;
/* Why a task that starts a new conversation does not run. */
const NEW_OFF = 'new-off: tasks that start a new conversation are turned off (agentTower.chat.scheduledNewConversations)';

const LIMITS = Object.freeze({
  concurrent: 3,
  commands: 3,
  queueMs: 30 * 60e3,
  staleMs: 2 * 60e3,
  heartbeatMs: 30e3,
  catchUpMs: 7 * 24 * 3600e3,
  lateMs: 2 * 60e3,
  failuresToPause: 3,
  tickMs: 30e3,
  wakeRetryMs: 60e3,
  wakeExpiryMs: 24 * 3600e3,
  wakeRepeats: 3,
});
const STATUSES = Object.freeze(['active', 'paused', 'pending', 'done', 'expired', 'missed', 'cancelled']);
/* The fields whose change makes a new revision, and those a request may change (a task's kind and needs are its own). */
const BEHAVIOR = Object.freeze(['prompt', 'schedule', 'tz', 'target', 'permission', 'whenClosed', 'maxRunMinutes', 'expiresAt', 'catchUp', 'command', 'kind', 'needs', 'wake']);
const PATCHABLE = Object.freeze(['name', ...BEHAVIOR.filter((k) => k !== 'kind' && k !== 'needs'), 'trust']);
/* A command task's command: its line, folder and time limit. */
const COMMAND_LINE_MAX = 4000;
const COMMAND_MINUTES = 30;
const COMMAND_MINUTES_MAX = 24 * 60;
/* Why a task that runs a command does not run. */
const COMMANDS_OFF = 'commands-off: tasks that run a command are turned off (agentTower.chat.scheduledCommands)';
/* The outcomes whose class counts toward pausing a task. */
const COUNTED = Object.freeze(['failed', 'timeout', 'waiting-approval']);
const OUTCOMES = Object.freeze(['done', 'failed', 'timeout', 'waiting-approval', 'skipped', 'unknown']);
/* The outcomes of a run that went: its message was sent (or may have been), and a one-time task is done after it. */
const RAN = Object.freeze(['done', 'failed', 'timeout', 'unknown']);
/* The reasons that pause a task at once. */
const PAUSE_AT_ONCE = Object.freeze(['target-gone', 'permission-widened', 'folder-changed', 'untrusted']);
const MAX_RUN_MINUTES = 24 * 60;
const DEFAULT_RUN_MINUTES = 120;
/* What a model's tasks are held to. A cron line's times are looked at over horizonDays from now, at most horizonSlots of
   them, for two closer than minMinutes. */
const MODEL_LIMITS = Object.freeze({ minMinutes: 5, perConversation: 5, horizonDays: 8, horizonSlots: 3000 });
/* The fields only the user sets: a model's request that gives one is refused. */
const USERS_ONLY = Object.freeze(['permission', 'trust', 'whenClosed']);
/* The states of a task that runs no more. */
const ENDED = Object.freeze(['done', 'expired', 'missed', 'cancelled']);
/* The states of a one-time task after which the scheduler removes it, and how long a day is. */
const REMOVED_AFTER = Object.freeze(['done', 'missed']);
const DAY_MS = 24 * 3600e3;
/* A conversation's key in the host: <engine>:<session id>. */
const HOST_KEY = /^[a-z][a-z0-9-]{0,39}:[^\s:]{1,200}$/;
const NAME_MAX = 200;
const PROMPT_MAX = 50000;
const SUMMARY_MAX = 300;

const { redact } = require('./redact');
const wakeMessage = require('./wake-message');
const modelCommand = require('./model-command');

/* The first paragraph of `text`, on one line, what looks like a credential taken out (redact.js), at most SUMMARY_MAX
   long. */
function summaryOf(text) {
  const first = String(text == null ? '' : text).replace(/\r\n/g, '\n').trim().split(/\n\s*\n/)[0] || '';
  const s = redact(first.replace(/\s+/g, ' ').trim());
  return s.length > SUMMARY_MAX ? `${s.slice(0, SUMMARY_MAX - 1)}…` : s;
}

/* The fixed word a reason starts with. */
const wordOf = (reason) => String(reason || '').split(':')[0].trim();
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
/* The most a target's shown title keeps. */
const TITLE_MAX = 200;
/* A target without what is only shown of it, for telling whether a change changes what the task does. */
const acting = (t) => (t && typeof t === 'object' ? Object.fromEntries(Object.entries(t).filter(([k]) => k !== 'title')) : t);

/* A task's number; 0 for none. */
const numberOf = (task) => (task && Number.isSafeInteger(task.number) && task.number > 0 ? task.number : 0);
/* Tasks in the order they were made: by createdAt, then by id. */
const byAge = (a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);
/* The number each of `tasks` holds, by id: its own, unless a task made before it holds it too. */
function holders(tasks) {
  const out = new Map(), taken = new Set();
  for (const t of [...tasks].sort(byAge)) {
    const n = numberOf(t);
    if (!n || taken.has(n)) continue;
    taken.add(n);
    out.set(t.id, n);
  }
  return out;
}
/* The least positive whole number not in `taken`. */
const leastFree = (taken) => { let n = 1; while (taken.has(n)) n++; return n; };

/* The dispatch until one that delivers is given: records the run as done without touching any conversation. */
const stubDispatch = async () => ({ outcome: 'done', reason: 'dispatch-stub' });

function createScheduler(deps = {}) {
  const store = deps.store;
  const now = deps.now || Date.now;
  const timers = deps.timers || { setTimeout, clearTimeout };
  const limits = Object.assign({}, LIMITS, deps.limits || {});
  const say = (line) => { try { if (deps.log) deps.log(`scheduled tasks: ${line}`); } catch (_) { /* not logged */ } };
  const machine = deps.machine || require('./machine').machineId();
  const machineLabel = deps.machineLabel !== undefined ? String(deps.machineLabel) : require('./machine').machineLabel();
  const alive = deps.alive || ((pid, start) => require('../supervisors/proc-start').alive(pid, start));
  const pid = deps.pid || process.pid;
  const procStart = (() => { try { const s = require('../supervisors/proc-start').startOf(pid); return s === null ? null : String(s); } catch (_) { return null; } })();
  const targetGone = deps.targetGone || (async () => null);
  let dispatch = typeof deps.dispatch === 'function' ? deps.dispatch : stubDispatch;
  const commands = deps.commands || null;
  const platform = deps.platform || process.platform;
  const emit = (id) => { try { if (deps.emit) deps.emit(id); } catch (e) { say(`telling the windows of ${id}: ${(e && e.message) || e}`); } };
  /* A command task's run that ended, or was skipped, for the host to tell the user of it (deps.onRun). */
  const ranCommand = (task, doc) => { if (isCommand(task) && typeof deps.onRun === 'function') { try { deps.onRun(task, doc); } catch (e) { say(`task ${task.id}: ${(e && e.message) || e}`); } } };

  /* The runs waiting: { id, slot, catchUp, manual, extra, queuedAt }. */
  const queue = [];
  /* The runs under way, by task: { slot, n, key, owner, record }. */
  const running = new Map();
  /* Tasks removed while a run of theirs was under way: what the run writes afterwards is dropped. */
  const deleted = new Set();
  /* The wakes being sent, by task: { key, runIds }; the tasks with wakes to send, and when each is tried next (0 now);
     the conversations whose end of turn is waited for. */
  const waking = new Map();
  const wakeTasks = new Set();
  const wakeAt = new Map();
  const idleWatched = new Set();
  let timer = null;
  let passing = null;
  let again = false;
  let stopped = false;
  let started = false;
  let on = false;
  /* Whether the tasks that start a new conversation run as well, and those that run a command. */
  let newOn = false;
  let cmdOn = false;
  /* Whether a pass has read the switches once. */
  let passed = false;
  /* Why nothing runs though the switch is on, or ''. */
  let blockedWhy = '';
  let holding = false;
  let wanting = false;
  let soonest = 0;
  /* When the soonest one-time task is to be removed, 0 for none. */
  let removeSoonest = 0;
  let beatAt = 0;

  const oneShot = (task) => !!(task && task.schedule && task.schedule.type === 'at');
  const anchorOf = (task) => Number(task && task.createdAt) || 0;
  const approvedNow = (task) => !!(task && task.approval && task.approval.state === 'approved' && task.approval.revision === task.revision);
  /* A task that sends to an existing conversation, one that starts a new conversation while those run, or one that runs
     a command while those run (waking no conversation, an existing one, or a new one each time). */
  const commandRunnable = (task) => task.target.kind === 'none' || ((task.target.kind === 'conversation' || startsNew(task.target)) && !!wakeWhenOf(task));
  /* One that wakes a new conversation runs only while those that start one run too. */
  const executable = (task) => !!(task && task.target && (isCommand(task) ? cmdOn && commandRunnable(task) && (!startsNew(task.target) || newOn)
    : task.target.kind === 'conversation' || (startsNew(task.target) && newOn)));
  /* A task of a kind this build runs, whether or not its switch is on now. */
  const runnable = (task) => !!(task && task.target && (isCommand(task) ? commandRunnable(task) : task.target.kind === 'conversation' || startsNew(task.target)));
  const readOnlyOf = (task, state) => {
    if (tooNew(task) || tooNew(state) || unknownNeeds(task).length) return 'format-newer';
    if (String((task && task.machine) || '') !== machine) return 'machine-other';
    /* A command that wakes no conversation has no agent. */
    if (!(isCommand(task) && task.target && task.target.kind === 'none') && !knownAgent(String((task && task.target && task.target.engine) || ''))) return 'agent-unknown';
    return null;
  };
  const blankState = (id, status = 'active', pausedReason = null) => ({ status, pausedReason, nextDueAt: 0, offsetMs: time.offsetOf(id), lastRun: null, failures: { class: null, count: 0 } });
  const plainState = (s) => { const o = Object.assign({}, s); delete o.format; delete o.writer; return o; };
  const lastOf = (r) => ({ runId: r.runId, slot: r.slot, outcome: r.outcome, at: r.endedAt || r.dispatchedAt || now() });
  const inFlight = (id) => running.has(id) || queue.some((q) => q.id === id);
  /* Whether a record of a slot is of a run that went, or may have: a one-time task is done once it has one. */
  const went = (r) => Number(r.doc.dispatchedAt) > 0 && (r.doc.outcome === 'dispatched' || RAN.includes(r.doc.outcome));
  /* Whether queued run `q` of one-time task `task` in state `s` is its one run: one at its time while it is active, or
     its run now (`once`) while it is active or paused by the user. */
  const endsOnce = (task, s, q) => oneShot(task) && (q.manual ? q.once === true && (s.status === 'active' || s.status === 'paused') : s.status === 'active');
  /* How a run that ended leaves state `s` of `task`: paused at once for a reason of PAUSE_AT_ONCE (`word`), else a
     one-time task's one run done with: done when it went, missed when not. */
  function ended(s, task, q, word, outcome) {
    if (s.retrySlot === q.slot) delete s.retrySlot;
    if (s.status === 'active' && PAUSE_AT_ONCE.includes(word)) { s.status = 'paused'; s.pausedReason = word; return true; }
    if (endsOnce(task, s, q)) { s.status = RAN.includes(outcome) ? 'done' : 'missed'; return true; }
    return false;
  }
  const slotOfRun = (runId, id) => { const s = String(runId || ''); return s.startsWith(`${id}-`) ? Number(s.slice(id.length + 1)) || 0 : 0; };
  /* When a one-time task in state `s` was done or missed, as a state an earlier build wrote can tell it: its last run's
     time, else the task's last change; 0 when neither is known. */
  const endedOf = (task, s) => (Number(s.endedAt) > 0 ? Number(s.endedAt) : Number(s.lastRun && s.lastRun.at) > 0 ? Number(s.lastRun.at) : Number(task && task.updatedAt) || 0);
  /* When one-time task `task` in state `s` is removed, with `days` from enabled.json; 0 when it is not. */
  const removeAtOf = (task, s, days) => {
    if (!(days > 0) || !oneShot(task) || !REMOVED_AFTER.includes(s && s.status)) return 0;
    const at = endedOf(task, s);
    return at > 0 ? at + days * DAY_MS : 0;
  };

  /* Every write of a state keeps when a one-time task became done or missed, the first write that finds it so. */
  const writeState = (id, s) => {
    if (REMOVED_AFTER.includes(s.status)) { if (!(Number(s.endedAt) > 0)) s.endedAt = now(); } else delete s.endedAt;
    return store.putState(id, plainState(s));
  };
  /* Reads task `id`'s state, lets fn change it, and writes it; null for a task this host leaves alone. */
  function patchState(id, fn) {
    const task = store.task(id);
    if (!task || deleted.has(id)) return null;
    const s = plainState(store.state(id) || blankState(id));
    if (readOnlyOf(task, s)) return null;
    fn(s, task);
    writeState(id, s);
    emit(id);
    return s;
  }

  /* A record for slot `slot` of task `id` that did not run. */
  function note(id, slot, outcome, reason, extra = {}) {
    const n = store.runsOfSlot(id, slot).length + 1;
    const doc = Object.assign({ runId: `${id}-${slot}`, slot, catchUp: false, claimedAt: 0, dispatchedAt: 0, endedAt: now(), outcome, reason: reason || null,
      conversationKey: null, summary: '', seen: false }, extra);
    store.putRun(id, slot, n, doc);
    return doc;
  }

  function dropQueued(id, reason) {
    for (const q of queue.filter((x) => x.id === id)) {
      queue.splice(queue.indexOf(q), 1);
      if (reason) note(id, q.slot, 'skipped', reason, q.extra);
    }
  }

  /* ---------- numbers ---------- */

  /* Every task in the store, but one removed while a run of it is under way. */
  const allTasks = () => store.ids().map((id) => (deleted.has(id) ? null : store.task(id))).filter((t) => t && typeof t.id === 'string');

  /* Gives each task this host may change that holds no number (holders()) the least one free, in the order they were
     made, and tells the windows; the numbers held afterwards, by id. A task that cannot be written keeps none. */
  function number(all = allTasks()) {
    const held = holders(all);
    const taken = new Set(held.values());
    for (const task of [...all].sort(byAge)) {
      if (held.has(task.id) || readOnlyOf(task, store.state(task.id))) continue;
      const n = leastFree(taken);
      const next = Object.assign({}, task, { number: n });
      delete next.format; delete next.writer;
      try { store.putTask(next); } catch (e) { say(`numbering task ${task.id}: ${(e && e.message) || e}`); continue; }
      taken.add(n);
      held.set(task.id, n);
      say(`task ${task.id} numbered ${n}`);
      emit(task.id);
    }
    return held;
  }

  /* ---------- the claim ---------- */

  function staleClaim(o) {
    if (o === undefined) return false;
    const beat = Number(o && (o.heartbeatAt || o.at)) || 0;
    if (o && String(o.machine || '') === machine && Number(o.pid) > 0 && !alive(Number(o.pid), o.procStart || null)) return true;
    return now() - beat > limits.staleMs;
  }

  /* Takes over task `id`'s claim left by `o`: the run it was for is marked unknown when it was sent, skipped when not. */
  function takeOver(id, o) {
    if (!store.takeOver(id)) return false;
    const slot = slotOfRun(o && o.runId, id);
    say(`took over the claim of task ${id}, left by process ${(o && o.pid) || 'unknown'}`);
    if (!slot) return true;
    const recs = store.runsOfSlot(id, slot);
    const last = recs[recs.length - 1];
    let r = null;
    if (last && last.doc.outcome === 'dispatched') {
      r = Object.assign({}, last.doc, { outcome: 'unknown', reason: 'host-gone: the process that sent it stopped before the run ended', endedAt: now() });
      delete r.format; delete r.writer;
      store.putRun(id, slot, last.n, r);
    } else if (!recs.length) r = note(id, slot, 'skipped', 'host-stopped: the process that claimed it stopped before sending it');
    if (r) patchState(id, (s) => { s.lastRun = lastOf(r); });
    return true;
  }

  /* What a host that stopped left: stale claims taken over, and records left dispatched with no claim marked unknown. */
  function recover() {
    for (const id of store.ids()) {
      const task = store.task(id);
      if (!task || readOnlyOf(task, store.state(id))) continue;
      const o = store.claimOf(id);
      if (o !== undefined && isCommand(task) && commands) { if (!running.has(id)) adoptRun(task, o); continue; }
      if (o !== undefined) { if (!running.has(id) && staleClaim(o)) takeOver(id, o); continue; }
      for (const r of store.runs(id)) {
        if (r.doc.outcome !== 'dispatched') continue;
        const doc = Object.assign({}, r.doc, { outcome: 'unknown', reason: 'host-gone: the host that sent it stopped before the run ended', endedAt: now() });
        delete doc.format; delete doc.writer;
        store.putRun(id, r.slot, r.n, doc);
        patchState(id, (s) => { if (s.lastRun && s.lastRun.runId === doc.runId) s.lastRun = lastOf(doc); });
      }
    }
    recoverWakes();
  }

  /* What an earlier host left of the wakes: one queued waits to be sent, one being handed over counts as sent, though it
     may not have arrived, and one sent whose turn was waited for ends unknown; each task with wakes left is tried at once. */
  function recoverWakes() {
    const unsure = 'uncertain: the background process stopped while it handed the message over, so it may not have arrived';
    for (const id of store.ids()) {
      const task = store.task(id);
      if (!isCommand(task) || readOnlyOf(task, store.state(id))) continue;
      const recs = store.runs(id).filter((r) => r.doc.wake && typeof r.doc.wake === 'object');
      writeWakes(id, recs.filter((r) => r.doc.wake.state === 'queued'), (w) => Object.assign(w, { state: 'pending', reason: 'host-stopped: the background process stopped before it was sent' }));
      writeWakes(id, recs.filter((r) => r.doc.wake.state === 'handing'), (w) => Object.assign(w, { state: w.mergedInto ? 'merged' : 'sent', sentAt: Number(w.handingAt) || now(), reason: unsure }));
      writeWakes(id, recs.filter((r) => r.doc.wake.state === 'sent' && !r.doc.wake.outcome), (w) => Object.assign(w, { outcome: 'unknown',
        reason: w.reason || 'host-gone: the background process stopped before the turn the message started ended' }));
      const s = store.state(id);
      if (openWakes(id).length || (s && s.wakePending)) { summarize(id); wakeAt.set(id, 0); }
    }
  }

  /* Takes on the run of command task `task` an earlier host left under way, whose claim's owner wrote `o`: it counts as
     under way here at once, and ends as deps.commands.adopt() finds it. A claim whose run never got its record is taken
     over as a prompt task's is. */
  function adoptRun(task, o) {
    const id = task.id;
    const slot = slotOfRun(o && o.runId, id);
    const recs = slot ? store.runsOfSlot(id, slot) : [];
    const last = recs[recs.length - 1];
    if (!o || !o.runId || !last || last.doc.outcome !== 'dispatched') { if (staleClaim(o)) takeOver(id, o); return; }
    const record = Object.assign({}, last.doc);
    delete record.format; delete record.writer;
    const r = { slot, n: last.n, key: '', owner: {}, record, command: true };
    running.set(id, r);
    const q = { id, slot, catchUp: !!record.catchUp, manual: false, once: false, extra: {} };
    Promise.resolve().then(() => commands.adopt(task, o, r.owner)).then((res) => {
      if (res && res.lost) { if (running.get(id) === r) running.delete(id); say(`the run ${o.runId} of task ${id} is another host's now`); reckon(); pump(); return; }
      end(store.task(id) || task, q, r, res);
    }, (e) => {
      say(`taking on the run ${o.runId} of task ${id}: ${(e && e.message) || e}`);
      end(store.task(id) || task, q, r, { outcome: 'unknown', reason: `keeper-gone: ${String((e && e.message) || e).slice(0, 200)}` });
    });
  }

  function beat() {
    if (!running.size || now() - beatAt < limits.heartbeatMs) return;
    beatAt = now();
    for (const [id, r] of running) {
      /* An owner a run taken on fills in only once it has the claim. */
      if (!r.owner || !r.owner.pid) continue;
      r.owner.heartbeatAt = beatAt;
      store.heartbeat(id, r.owner);
    }
  }

  /* ---------- due slots ---------- */

  /* The record of slot `slot` of command task `id` skipped because the run before it still runs: the record of the slot
     skipped so before, when that is the task's latest, counts one more; else a new one. */
  function busyCommand(id, slot, extra) {
    const why = 'command-busy: the run before it is still running';
    const last = store.runs(id).pop();
    if (last && last.doc.outcome === 'skipped' && wordOf(last.doc.reason) === 'command-busy') {
      const doc = Object.assign({}, last.doc, { endedAt: now(), lastSlot: slot, command: Object.assign({}, last.doc.command, { count: (Number(last.doc.command && last.doc.command.count) || 1) + 1 }) });
      delete doc.format; delete doc.writer;
      store.putRun(id, last.slot, last.n, doc);
      emit(id);
      ranCommand(store.task(id), doc);
      return doc;
    }
    const doc = note(id, slot, 'skipped', why, Object.assign({ command: { count: 1 } }, extra));
    ranCommand(store.task(id), doc);
    return doc;
  }

  /* Puts the run of slot `slot` in the queue, or records why not. */
  function offer(task, s, slot, { catchUp = false, extra = {}, manual = false, once = false } = {}) {
    const id = task.id;
    /* A slot runs once; a one-time task's resumed slot (retrySlot) once more. */
    const had = store.runsOfSlot(id, slot).length;
    if (!manual && had && s.retrySlot !== slot) return null;
    if (inFlight(id)) {
      const r = isCommand(task) ? busyCommand(id, slot, extra) : note(id, slot, 'skipped', 'busy-slot: the run before it has not ended', extra);
      s.lastRun = lastOf(r);
      if (oneShot(task) && !manual) s.status = 'missed';
      return null;
    }
    const q = { id, slot, catchUp, manual, once, extra, queuedAt: now(), had: manual ? 0 : had };
    queue.push(q);
    return q;
  }

  /* Moves active task `task` with state `s` on to now: true when `s` changed. `live` is the windows' switch for the
     task's kind. */
  function advance(task, s, live) {
    const id = task.id, t = now();
    if (s.status !== 'active') return false;
    if (!approvedNow(task)) { s.status = 'pending'; s.pausedReason = 'approval-needed'; dropQueued(id); return true; }
    if (task.expiresAt && t >= Number(task.expiresAt)) { s.status = 'expired'; s.nextDueAt = 0; dropQueued(id); return true; }
    if (!Number.isFinite(Number(s.offsetMs))) s.offsetMs = time.offsetOf(id);
    const off = Number(s.offsetMs) || 0;
    if (!(Number(s.nextDueAt) > 0)) {
      /* A one-time task's run waits in the queue or is under way. */
      if (inFlight(id)) return false;
      if (!oneShot(task)) {
        const next = time.nextSlot(task.schedule, task.tz, t, { anchor: anchorOf(task) });
        if (!next) return false;
        s.nextDueAt = next;
        return true;
      }
      /* A one-time task is done once its slot was sent, missed once it was recorded otherwise; one never recorded (its
         host stopped while it waited in the queue) is due by the rules below. */
      const slot = Number(s.runNowSlot) > 0 ? Number(s.runNowSlot) : time.nextSlot(task.schedule, task.tz, 0);
      const recs = slot ? store.runsOfSlot(id, slot) : [];
      if (recs.some(went)) { s.status = 'done'; return true; }
      if ((recs.length && s.retrySlot !== slot) || !slot) { s.status = 'missed'; delete s.retrySlot; return true; }
      s.nextDueAt = slot;
      if (slot + off > t) return true;
    }
    const due = Number(s.nextDueAt);
    if (due + off > t) return false;
    const last = time.lastSlot(task.schedule, task.tz, t - off, { anchor: anchorOf(task), notBefore: due }) || due;
    const missed = Math.max(0, time.countSlots(task.schedule, task.tz, due, last, { anchor: anchorOf(task) }) - 1);
    const extra = missed ? { missed } : {};
    s.nextDueAt = oneShot(task) ? 0 : time.nextSlot(task.schedule, task.tz, last, { anchor: anchorOf(task) });
    if (!live) {
      /* The windows' switch is off: the slot goes by unrun, and a one-time task with it. */
      const off = on && isCommand(task) ? 'switched-off: tasks that run a command were turned off when it came'
        : on && startsNew(task.target) ? 'switched-off: tasks that start a new conversation were turned off when it came' : 'switched-off: scheduled tasks were turned off when it came';
      if (oneShot(task)) { s.lastRun = lastOf(note(id, last, 'discarded', off, extra)); s.status = 'missed'; delete s.retrySlot; }
      return true;
    }
    if (t - (last + off) <= limits.lateMs) { offer(task, s, last, { extra }); return true; }
    let why = '';
    if (task.catchUp === false) why = 'catch-up-off: it came while the conversation host was not running, and the task does not catch up';
    else if (t - last > limits.catchUpMs) why = `too-old: it came while the conversation host was not running, more than ${Math.round(limits.catchUpMs / 86400e3)} days ago`;
    if (why) {
      s.lastRun = lastOf(note(id, last, 'discarded', why, extra));
      if (oneShot(task)) { s.status = 'missed'; delete s.retrySlot; }
      return true;
    }
    offer(task, s, last, { catchUp: true, extra });
    return true;
  }

  /* The runs that waited too long in the queue are skipped. */
  function expireQueue() {
    for (const q of [...queue]) {
      if (now() - q.queuedAt <= limits.queueMs) continue;
      queue.splice(queue.indexOf(q), 1);
      const r = note(q.id, q.slot, 'skipped', `queue-timeout: it waited more than ${Math.round(limits.queueMs / 60e3)} minutes for its turn`, q.extra);
      patchState(q.id, (s, task) => { s.lastRun = lastOf(r); if (endsOnce(task, s, q)) s.status = 'missed'; });
      ranCommand(store.task(q.id), r);
    }
  }

  /* Whether the host should keep running for this machine's tasks, and when the next of them is due. */
  function reckon() {
    let hold = false;
    let next = 0;
    for (const id of store.ids()) {
      const task = store.task(id);
      const s = store.state(id);
      if (!task || !s || readOnlyOf(task, s) || !executable(task) || s.status !== 'active' || !approvedNow(task)) continue;
      if (task.whenClosed !== false && closedOkTask(task)) hold = true;
      const at = Number(s.nextDueAt) > 0 ? Number(s.nextDueAt) + (Number(s.offsetMs) || 0) : 0;
      if (at && (!next || at < next)) next = at;
    }
    soonest = next;
    /* A wake that can go with no window keeps the host up until it goes or is given up; one that waits for a window
       does not: a window brings the host. Nor one to a new conversation while those are off. */
    let wakeHold = false;
    for (const id of cmdOn ? wakeTasks : []) {
      const task = store.task(id);
      const s = task ? store.state(id) : null;
      if (!task || !s || readOnlyOf(task, s) || s.status === 'paused' || s.status === 'pending' || !approvedNow(task) || task.whenClosed === false || !closedOk(task.target)
        || (startsNew(task.target) && !newOn)) continue;
      wakeHold = true;
      break;
    }
    /* The user's answer to running the tasks while VS Code is closed: no to that, and a task kept for it no longer keeps
       the host up once the last window goes; it still wants the entry, which that answer keeps out. */
    const closedAllowed = store.enabled().autostart !== false;
    const was = holding;
    holding = on && (((hold || wakeHold) && closedAllowed) || running.size > 0 || queue.length > 0 || waking.size > 0);
    if (was !== holding && deps.onHold) { try { deps.onHold(holding); } catch (_) { /* the listener's own */ } }
    const wasWanting = wanting;
    wanting = on && hold;
    if (wasWanting !== wanting && deps.onWant) { try { deps.onWant(wanting); } catch (_) { /* the listener's own */ } }
  }

  /*
   * Takes the switches as enabled.json `sw` and deps.blocked() have them now, as each pass does first and as list() and
   * runNow() do before they answer: between two passes a window that reaches the host writes enabled.json and asks for
   * the list at once, and the host's first pass may have come while no window had reached it (blocked() then says
   * uninstalled where no editor's extensions folder it knows holds a copy). What the windows show of every task follows
   * the switches (schedules.list on, newConversations, commands): a change of one is told as a change of all, after the
   * first pass. Turned off, or Agent Tower uninstalled, the commands under way stop. Whether a switch changed.
   */
  function takeSwitches(sw) {
    try { blockedWhy = typeof deps.blocked === 'function' ? String(deps.blocked() || '') : ''; } catch (_) { blockedWhy = ''; }
    const switchWas = `${on} ${newOn} ${cmdOn}`;
    on = sw.enabled && sw.runInBackground && !blockedWhy;
    newOn = on && sw.newConversations === true;
    const cmdWas = cmdOn;
    cmdOn = on && sw.commands === true;
    const changed = switchWas !== `${on} ${newOn} ${cmdOn}`;
    if (passed && changed) emit('');
    if (cmdWas && !cmdOn) stopCommands(String(blockedWhy).startsWith('uninstalled') ? 'uninstall' : 'switch-off');
    return changed;
  }
  /* The switches taken now for a request's answer; a change is acted on by a pass right after, once the scheduler has
     started. */
  function switchesNow() {
    if (takeSwitches(store.enabled()) && started) tick();
  }

  async function pass() {
    const sw = store.enabled();
    takeSwitches(sw);
    passed = true;
    const days = Number(sw.removeOneTimeAfterDays);
    number();
    beat();
    expireQueue();
    removeSoonest = 0;
    for (const id of store.ids()) {
      if (deleted.has(id)) continue;
      const task = store.task(id);
      if (!task) continue;
      const stored = store.state(id);
      if (readOnlyOf(task, stored)) continue;
      /* A task whose state says it has wakes to send is tried, as one another host left. */
      if (stored && stored.wakePending && Number(stored.wakePending.count) > 0 && !wakeTasks.has(id)) { wakeTasks.add(id); wakeAt.set(id, 0); }
      if (!runnable(task)) continue;
      const s = plainState(stored || blankState(id, approvedNow(task) ? 'active' : 'pending', approvedNow(task) ? null : 'approval-needed'));
      let changed = !stored;
      try { changed = advance(task, s, isCommand(task) ? cmdOn && (!startsNew(task.target) || newOn) : startsNew(task.target) ? newOn : on) || changed; } catch (e) { say(`task ${id}: ${(e && e.message) || e}`); }
      /* A state an earlier build left done or missed is given the time it ended, once. */
      if (stored && REMOVED_AFTER.includes(stored.status) && REMOVED_AFTER.includes(s.status) && !(Number(s.endedAt) > 0)) { s.endedAt = endedOf(task, s) || now(); changed = true; }
      if (changed) { writeState(id, s); emit(id); }
      const at = on ? removeAtOf(task, s, days) : 0;
      /* A one-time task whose result still waits to reach its conversation stays. */
      if (!at || inFlight(id) || wakeTasks.has(id) || waking.has(id)) continue;
      if (now() >= at) {
        remove({ id }, { kind: 'user' }, { archive: false, why: `removed, ${days} day${days === 1 ? '' : 's'} after it ${s.status === 'done' ? 'ran' : 'was missed'}` });
        continue;
      }
      if (!removeSoonest || at < removeSoonest) removeSoonest = at;
    }
    if (commands && typeof commands.sweep === 'function') { try { commands.sweep(); } catch (e) { say(`the claims of removed tasks: ${(e && e.message) || e}`); } }
    reckon();
    pump();
  }

  /* Runs a pass now, or once the one under way ends. */
  function tick() {
    if (stopped) return Promise.resolve();
    if (passing) { again = true; return passing; }
    passing = (async () => {
      try {
        do { again = false; await pass(); } while (again && !stopped);
      } catch (e) { say(`a pass failed: ${(e && e.stack) || e}`); }
      passing = null;
      arm();
    })();
    return passing;
  }

  function arm() {
    if (stopped || !started) return;
    if (timer) timers.clearTimeout(timer);
    let wait = limits.tickMs;
    if (on && soonest) wait = Math.min(wait, soonest - now());
    if (on && removeSoonest) wait = Math.min(wait, removeSoonest - now());
    /* The next wake to try again. */
    for (const id of on ? wakeTasks : []) { const at = wakeAt.get(id) || 0; if (at > now()) wait = Math.min(wait, at - now()); }
    timer = timers.setTimeout(() => { timer = null; tick(); }, Math.max(50, wait));
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  /* ---------- runs ---------- */

  function pump() {
    if (stopped || !on) return;
    queue.sort((a, b) => a.slot - b.slot || a.queuedAt - b.queuedAt);
    for (const q of [...queue]) {
      const task = store.task(q.id);
      const command = isCommand(task);
      /* Commands and turns have limits of their own; a wake being sent is a turn. */
      const busy = [...running.values()].filter((r) => !!r.command === command).length + (command ? 0 : waking.size);
      if (busy >= (command ? limits.commands : limits.concurrent)) continue;
      const key = command ? '' : (task && task.target && task.target.key) || '';
      if (key && ([...running.values()].some((r) => r.key === key) || [...waking.values()].some((w) => w.key === key))) continue;
      queue.splice(queue.indexOf(q), 1);
      const r = { slot: q.slot, n: 0, key, owner: null, record: null, command };
      running.set(q.id, r);
      begin(q, r).catch((e) => {
        say(`the run of task ${q.id}: ${(e && e.stack) || e}`);
        if (running.get(q.id) === r) { running.delete(q.id); if (r.owner) store.release(q.id); }
        reckon();
        pump();
      });
    }
    wakePump();
  }

  /* Why nothing runs now: the reason blocked() names, in the words of the host's log line, else the windows' switch. */
  const offWhy = () => (blockedWhy ? `off: ${blockedWhy}` : 'off: scheduled tasks are turned off, or agentTower.chat.runInBackground is');
  /* Why queued run `q` of `task` does not start now, or ''. A task this host never runs says so first; then, while
     nothing runs, that (offWhy), before the switch of the task's kind, which is off then only because everything is. */
  function startWhy(task, s, q) {
    const ro = readOnlyOf(task, s);
    if (ro) return `${ro}: this host does not run it`;
    if (!runnable(task)) return isCommand(task) ? 'not-runnable: this version of Agent Tower runs a command that wakes no conversation, an existing one or a new one'
      : 'not-runnable: its target is not an existing conversation';
    if (!on) return offWhy();
    if (!executable(task)) return isCommand(task) && !cmdOn ? COMMANDS_OFF : NEW_OFF;
    if (!approvedNow(task)) return 'approval-needed: the user has not approved this revision';
    const status = (s && s.status) || 'active';
    if (status === 'cancelled' || status === 'pending') return `${status}: the task does not run`;
    if (!q.manual && status !== 'active') return `${status}: the task is not active`;
    return '';
  }

  async function begin(q, r) {
    const id = q.id;
    const left = (outcome, reason) => {
      running.delete(id);
      if (!deleted.has(id) && store.task(id)) {
        const rec = note(id, q.slot, outcome, reason, q.extra);
        patchState(id, (s, task) => {
          s.lastRun = lastOf(rec);
          ended(s, task, q, wordOf(reason), outcome);
        });
      }
      reckon();
      pump();
    };
    let task = store.task(id);
    if (!task || deleted.has(id)) { running.delete(id); reckon(); pump(); return; }
    const why = startWhy(task, store.state(id), q);
    if (why) { left('skipped', why); return; }
    let gone = null;
    /* A command runs whatever became of the conversation it wakes: that is looked at when a wake goes (sendWake). */
    if (!startsNew(task.target) && !isCommand(task)) { try { gone = await targetGone(task); } catch (_) { gone = null; } }
    if (gone === true) {
      left('skipped', 'target-gone: its target conversation is not among this machine\'s conversations');
      return;
    }
    if (deleted.has(id) || !store.task(id)) { running.delete(id); reckon(); pump(); return; }
    if (stopped) { left('skipped', 'host-stopped: the conversation host stopped before it was sent'); return; }
    const runId = `${id}-${q.slot}`;
    const owner = { pid, procStart, machine, runId, at: now(), heartbeatAt: now() };
    let c = store.claim(id, owner);
    /* A command's claim may be its keeper's still: an earlier host's is taken on at start (adoptRun), never here. */
    if (!c.ok && !isCommand(task) && staleClaim(c.owner)) { takeOver(id, c.owner); c = store.claim(id, owner); }
    if (!c.ok) { left('skipped', 'busy-slot: another process holds the claim of this task\'s run'); return; }
    r.owner = owner;
    /* Another host may have run this slot meanwhile (two hosts as one hands over to the next). */
    if (!q.manual && store.runsOfSlot(id, q.slot).length > (q.had || 0)) { store.release(id); running.delete(id); reckon(); pump(); return; }
    task = store.task(id);
    if (!task || startWhy(task, store.state(id), q)) { store.release(id); r.owner = null; left('skipped', startWhy(task || {}, store.state(id), q) || 'removed: the task is gone'); return; }
    const t = now();
    /* The conversation the task's latest run started, for a task that starts one. */
    const previousKey = startsNew(task.target) ? ((store.runs(id).filter((x) => x.doc.conversationKey).pop() || { doc: {} }).doc.conversationKey || '') : '';
    r.n = store.runsOfSlot(id, q.slot).length + 1;
    r.record = { runId, slot: q.slot, catchUp: !!q.catchUp, claimedAt: owner.at, dispatchedAt: t, endedAt: 0, outcome: 'dispatched', reason: null,
      conversationKey: null, summary: '', seen: false, ...q.extra };
    store.putRun(id, q.slot, r.n, r.record);
    patchState(id, (s) => { s.lastRun = lastOf(r.record); });
    /* The conversation a run starts, kept in its record at once. */
    const onConversation = (key) => {
      const k = typeof key === 'string' ? key.slice(0, 200) : '';
      if (!k || r.record.outcome !== 'dispatched' || deleted.has(id) || !store.task(id) || running.get(id) !== r) return;
      r.record.conversationKey = k;
      store.putRun(id, q.slot, r.n, r.record);
      emit(id);
    };
    if (isCommand(task)) {
      /* The fingerprint of the files the command named at its run before, for the record to say whether they changed. */
      const prev = store.runs(id).map((x) => x.doc).filter((d) => d.runId !== runId && d.command && d.command.fingerprint && Array.isArray(d.command.fingerprint.files)).pop();
      let result;
      try {
        result = commands ? await commands.run(task, { runId, slot: q.slot, catchUp: !!q.catchUp, manual: !!q.manual, n: r.n, owner, previousFingerprint: prev ? prev.command.fingerprint.files : null })
          : { outcome: 'failed', reason: 'cannot-start: this host runs no commands' };
      } catch (e) { result = { outcome: 'failed', reason: `cannot-start: ${String((e && e.message) || e).slice(0, 200)}` }; }
      if (result && result.lost) { if (running.get(id) === r) running.delete(id); say(`the run ${runId} of task ${id} is another host's now`); reckon(); pump(); return; }
      end(task, q, r, result);
      return;
    }
    const minutes = Math.min(MAX_RUN_MINUTES, Math.max(1, Math.floor(Number(task.maxRunMinutes)) || DEFAULT_RUN_MINUTES));
    let limit = null;
    const result = await new Promise((resolve) => {
      limit = timers.setTimeout(() => resolve({ outcome: 'timeout', reason: `timeout: the run took longer than ${minutes} minutes` }), minutes * 60e3);
      if (limit && typeof limit.unref === 'function') limit.unref();
      Promise.resolve()
        .then(() => dispatch(task, { runId, slot: q.slot, catchUp: !!q.catchUp, manual: !!q.manual, prompt: task.prompt, target: task.target,
          ...(startsNew(task.target) ? { previousKey, onConversation } : {}) }, deps.context))
        .then(resolve, (e) => resolve({ outcome: 'failed', reason: `dispatch-error: ${String((e && e.message) || e).slice(0, 200)}` }));
    });
    timers.clearTimeout(limit);
    end(task, q, r, result);
  }

  /* Hands to deps.onRetire, once each, the conversations task `id` started that are past its latest KEEP_NEW, or with
     `all` every one not handed yet (the user deleted the task), and marks their records retired; the keys handed. */
  function retire(id, all = false) {
    if (typeof deps.onRetire !== 'function') return [];
    const task = store.task(id);
    if (!task || (task.target && task.target.temporary === true)) return [];
    /* A command's wakes start conversations at few of its runs, whose records go before KEEP_NEW of them are started:
       its state names those, newest last. */
    if (isCommand(task)) {
      const st = store.state(id) || {};
      const list = (Array.isArray(st.wakeStarted) ? st.wakeStarted : []).filter((k) => typeof k === 'string' && k);
      const gone = all ? list : list.slice(0, Math.max(0, list.length - KEEP_NEW));
      if (!gone.length) return [];
      const keys = [...new Set(gone)];
      try { deps.onRetire(task, keys); } catch (e) { say(`the conversations of task ${id} to archive: ${(e && e.message) || e}`); return []; }
      if (!all) patchState(id, (s) => { s.wakeStarted = (Array.isArray(s.wakeStarted) ? s.wakeStarted : []).filter((k) => !keys.includes(k)); });
      return keys;
    }
    const started = store.runs(id).filter((x) => typeof x.doc.conversationKey === 'string' && x.doc.conversationKey && (all || x.doc.outcome !== 'dispatched'));
    const old = (all ? started : started.slice(0, Math.max(0, started.length - KEEP_NEW))).filter((x) => x.doc.retired !== true);
    if (!old.length) return [];
    const keys = [...new Set(old.map((x) => x.doc.conversationKey))];
    try { deps.onRetire(task, keys); } catch (e) { say(`the conversations of task ${id} to archive: ${(e && e.message) || e}`); return []; }
    if (!all) {
      for (const x of old) {
        const doc = Object.assign({}, x.doc, { retired: true });
        delete doc.format; delete doc.writer;
        store.putRun(id, x.slot, x.n, doc);
      }
    }
    return keys;
  }

  /* Writes the end of run `r`: the record, then the state, then the claim let go. */
  function end(task, q, r, result) {
    const id = task.id;
    const res = result && typeof result === 'object' ? result : {};
    let outcome = OUTCOMES.includes(res.outcome) ? res.outcome : 'unknown';
    const reason = typeof res.reason === 'string' && res.reason ? res.reason.slice(0, 300) : (outcome === 'unknown' ? 'no-outcome: the run gave none' : null);
    running.delete(id);
    /* A task removed while its command ran: the keeper has ended, and its claim folder goes now. */
    if (deleted.has(id) || !store.task(id)) { if (r.command) store.release(id); reckon(); pump(); return; }
    const command = isCommand(task);
    /* A model's command whose files changed since the user approved them: before the run nothing ran (script-changed);
       during it the result is kept and wakes nobody. Either way the task waits for the user's approval again. */
    const changedFiles = command && (wordOf(reason) === 'script-changed' || !!(res.command && res.command.scriptChanged));
    /* A task that wakes its conversation when the command prints something only records an exit code. */
    if (command && outcome === 'failed' && wordOf(reason) === 'exit' && wakeWhenOf(task) === 'output') outcome = 'done';
    Object.assign(r.record, { endedAt: now(), outcome, reason, conversationKey: typeof res.conversationKey === 'string' && res.conversationKey ? res.conversationKey.slice(0, 200) : r.record.conversationKey || null,
      summary: command ? String(res.summary || '').slice(0, SUMMARY_MAX) : summaryOf(res.summary) },
    command && res.command && typeof res.command === 'object' ? { command: Object.assign({}, r.record.command, res.command) } : {});
    /* Whether its result wakes the conversation, decided once, with the message's fixed part. */
    const wake = command && wakeWhenOf(task) && !changedFiles ? decideWake(task, r.record, store.state(id)) : null;
    if (wake) r.record.wake = wake;
    else if (changedFiles && wakeWhenOf(task) && wordOf(reason) !== 'script-changed') r.record.wake = { want: false, state: 'none', reason: `script-changed: ${String(res.command.scriptChanged).slice(0, 240)}` };
    store.putRun(id, q.slot, r.n, r.record);
    if (changedFiles) askAgain(task, wordOf(reason) === 'script-changed' ? reason : `script-changed: ${String(res.command.scriptChanged).slice(0, 240)}`);
    if (command && typeof store.capLogs === 'function') { try { store.capLogs(id); } catch (e) { say(`the logs of task ${id}: ${(e && e.message) || e}`); } }
    if (startsNew(task.target)) retire(id);
    const word = wordOf(reason);
    patchState(id, (s, t) => {
      s.lastRun = lastOf(r.record);
      /* A success that wakes nobody starts the count of the same result again; another result starts it anew. */
      if (wake && !wake.want && outcome === 'done') delete s.wakeRepeat;
      else if (wake && wake.want && wake.payload && !(s.wakeRepeat && s.wakeRepeat.key === wake.payload.resultKey)) s.wakeRepeat = { key: wake.payload.resultKey, count: 0 };
      const f = s.failures && typeof s.failures === 'object' ? s.failures : { class: null, count: 0 };
      const cls = command ? commandClass(outcome, reason) : COUNTED.includes(outcome) ? (outcome === 'failed' ? (word || 'failed') : outcome) : null;
      /* A command's exit code is its answer: it starts the count again, as a run that is done does. */
      if (outcome === 'done' || (command && word === 'exit')) s.failures = { class: null, count: 0 };
      else if (cls) s.failures = f.class === cls ? { class: cls, count: (Number(f.count) || 0) + 1 } : { class: cls, count: 1 };
      if (ended(s, t, q, word, outcome)) { /* paused, or a one-time task's end */ } else if (s.status === 'active' && s.failures.count >= limits.failuresToPause) {
        s.status = 'paused';
        s.pausedReason = `failures: ${s.failures.class}`;
        say(`task ${id} paused after ${s.failures.count} runs in a row that ended in ${s.failures.class}`);
      }
    });
    store.release(id);
    if (wake && wake.state === 'queued') { wakeTasks.add(id); wakeAt.set(id, 0); summarize(id); }
    ranCommand(task, r.record);
    reckon();
    pump();
    arm();
  }

  /* Task `task`, a model's command whose files changed since the user approved them (`why`, script-changed: …), waits for
     the approval of the same revision again: the files it was approved with go, kept as `again` for the user to see
     what changed, and `askedAt` is when this wait began, which tells it from an earlier wait of the same revision for
     the windows that tell the user of each wait once; its runs that wait are dropped, and it runs once approved. */
  function askAgain(task, why) {
    const now0 = store.task(task.id);
    if (!now0 || !isCommand(now0)) return;
    const approval = { state: 'pending', revision: now0.revision, at: 0, again: true, askedAt: now() };
    const next = Object.assign({}, now0, { approval });
    delete next.format; delete next.writer;
    store.putTask(next);
    dropQueued(task.id, 'approval-needed: its files changed since you approved them');
    patchState(task.id, (s) => { if (!ENDED.includes(s.status)) { s.status = 'pending'; s.pausedReason = String(why).slice(0, 300); } });
    say(`task ${task.id}: ${why}; it waits for approval again`);
    if (typeof deps.onAgain === 'function') { try { deps.onAgain(next); } catch (e) { say(`task ${task.id} waits for approval again: ${(e && e.message) || e}`); } }
  }

  /* The kind of failure of a command's run that counts toward pausing its task, or null: the time limit, a command that
     could not start, an environment that could not be read, a program not found, the same signal. */
  function commandClass(outcome, reason) {
    if (outcome === 'timeout') return 'timeout';
    if (outcome !== 'failed') return null;
    const w = wordOf(reason);
    if (['cannot-start', 'env-failed', 'registry-failed', 'not-found'].includes(w)) return w;
    if (w === 'signal') return `signal ${String(reason).slice(String(reason).indexOf(':') + 1).trim().split(/\s/)[0]}`;
    return null;
  }

  /* Asks the keeper of each command under way to stop, for `reason`; how many were asked. */
  function stopCommands(reason) {
    let n = 0;
    for (const [id, r] of running) if (r.command && commands && commands.stop(id, reason)) n++;
    return n;
  }
  /* Asks the keeper of task `id`'s command under way to stop. */
  function stopRun(args, reason = 'stop-run') {
    const id = String((args && args.id) || '');
    const r = running.get(id);
    if (!r || !r.command || !commands) return refuse('not-running: no command of this task is running');
    const runId = commands.stop(id, reason);
    return runId ? { stopping: runId } : refuse('not-running: no command of this task is running');
  }
  /* Resolves true once none of tasks `ids` has a command under way, false after `ms`. */
  async function settled(ids, ms) {
    const until = now() + ms;
    while (ids.some((id) => running.has(id)) && now() < until) await new Promise((res) => timers.setTimeout(res, 200));
    return !ids.some((id) => running.has(id));
  }

  /* ---------- wakes ---------- */

  /* The wake run `doc` of command task `task` makes, the task's state `s`: none, suppressed, or queued with its message's
     fixed part. */
  function decideWake(task, doc, s) {
    const when = wakeWhenOf(task);
    const failed = doc.outcome !== 'done';
    const c = doc.command && typeof doc.command === 'object' ? doc.command : {};
    if (wordOf(doc.reason) === 'stopped') return { want: false, state: 'none', reason: 'stopped: the run was stopped' };
    const want = when === 'always' || (when === 'failure' && failed) || (when === 'output' && (failed || c.news === true));
    if (!want) return { want: false, state: 'none', reason: when === 'output' ? 'quiet: it printed nothing' : 'succeeded: it succeeded' };
    const payload = wakeMessage.payloadOf(task, doc, { platform });
    const repeat = s && s.wakeRepeat && typeof s.wakeRepeat === 'object' && s.wakeRepeat.key === payload.resultKey ? Number(s.wakeRepeat.count) || 0 : 0;
    if (failed && repeat >= limits.wakeRepeats) {
      return { want: true, state: 'suppressed', reason: `repeat: the same result woke the conversation ${limits.wakeRepeats} times in a row`, payload: { target: payload.target, resultKey: payload.resultKey } };
    }
    return { want: true, state: 'queued', payload, tries: 0, handingAt: 0, sentAt: 0, expiresAt: now() + limits.wakeExpiryMs, outcome: null, reason: null, summary: '', mergedInto: null };
  }

  /* Rewrites the wake of each of records `recs` ({ slot, n }) of task `id` as fn(wake, doc) gives it, each record read
     again first; the records written. */
  function writeWakes(id, recs, fn) {
    const out = [];
    for (const x of recs) {
      const r = store.runsOfSlot(id, x.slot).find((y) => y.n === x.n);
      if (!r || !r.doc.wake || typeof r.doc.wake !== 'object') continue;
      const wake = fn(Object.assign({}, r.doc.wake), r.doc);
      if (!wake) continue;
      const doc = Object.assign({}, r.doc, { wake });
      delete doc.format; delete doc.writer;
      store.putRun(id, r.slot, r.n, doc);
      out.push({ slot: r.slot, n: r.n, doc });
    }
    if (out.length) emit(id);
    return out;
  }
  /* The records of task `id` whose wake may still go, oldest first. */
  const openWakes = (id) => store.runs(id).filter((r) => r.doc.wake && typeof r.doc.wake === 'object' && WAKE_OPEN.includes(r.doc.wake.state));

  /* Writes task `id`'s state.wakePending as its records say; a one-time task done or missed counts the days to its
     removal from when its last wake went. */
  function summarize(id) {
    const open = openWakes(id);
    if (open.length) wakeTasks.add(id); else { wakeTasks.delete(id); wakeAt.delete(id); }
    const stored = store.state(id);
    const newest = open.length ? open[open.length - 1].doc.wake : null;
    const next = newest ? { count: open.length, since: Math.min(...open.map((r) => Number(r.doc.endedAt) || r.slot)), state: String(newest.state), why: String(newest.reason || '').slice(0, 300) } : null;
    if (same((stored && stored.wakePending) || null, next)) return;
    patchState(id, (s) => {
      if (next) { s.wakePending = next; return; }
      delete s.wakePending;
      if (REMOVED_AFTER.includes(s.status)) s.endedAt = now();
    });
  }

  /* Counts a failed wake of class `cls` in state `s`, pausing the task at the limit. */
  function countWake(id, s, cls) {
    const f = s.wakeFailures && typeof s.wakeFailures === 'object' ? s.wakeFailures : { class: null, count: 0 };
    s.wakeFailures = f.class === cls ? { class: cls, count: (Number(f.count) || 0) + 1 } : { class: cls, count: 1 };
    if (s.status === 'active' && s.wakeFailures.count >= limits.failuresToPause) {
      s.status = 'paused';
      s.pausedReason = `failures: ${cls}`;
      say(`task ${id} paused after ${s.wakeFailures.count} wakes in a row that failed: ${cls}`);
    }
  }
  /* Pauses task `id` at once for `word`, as a run's reason of PAUSE_AT_ONCE does. */
  const pauseFor = (id, word) => patchState(id, (s) => { if (s.status === 'active') { s.status = 'paused'; s.pausedReason = word; } });

  /* Gives up the wakes `recs` of task `task` for `why` (a fixed word, a colon and what happened), and tells the host of
     the newest of them. */
  function giveUp(task, recs, why) {
    const done = writeWakes(task.id, recs, (w) => (WAKE_WAITING.includes(w.state) || w.state === 'handing' ? Object.assign(w, { state: 'given-up', reason: String(why).slice(0, 300), givenUpAt: now() }) : null));
    if (done.length) { say(`task ${task.id}: ${done.length} result${done.length === 1 ? '' : 's'} not delivered: ${why}`); ranCommand(task, done[done.length - 1].doc); }
    return done;
  }
  /* Holds the wakes `recs` of task `id` until it runs again, for `why`. */
  const hold = (id, recs, why) => writeWakes(id, recs, (w) => (w.state === 'held' && w.reason === why ? null : Object.assign(w, { state: 'held', reason: String(why).slice(0, 300) })));

  /* Tries the wakes of each task that has some and whose time to try has come, as the places for turns allow. */
  function wakePump() {
    if (stopped || !on) return;
    for (const id of [...wakeTasks]) {
      if (waking.has(id) || (wakeAt.get(id) || 0) > now()) continue;
      try { tryWake(id); } catch (e) { say(`the wakes of task ${id}: ${(e && e.stack) || e}`); }
    }
  }

  /* Looks at the wakes of task `id` as the task is now: gives up those that no longer go, holds the others while it does
     not run, and sends the oldest, with those after it to the same conversation with the same note, when a place is free. */
  function tryWake(id) {
    const task = deleted.has(id) ? null : store.task(id);
    if (!task) { wakeTasks.delete(id); wakeAt.delete(id); return; }
    const s = store.state(id) || {};
    if (readOnlyOf(task, s)) return;
    const open = openWakes(id).filter((r) => r.doc.wake.state !== 'handing');
    if (!open.length) { summarize(id); return; }
    const off = !wakeWhenOf(task) ? 'task-changed: the task no longer wakes a conversation'
      : s.status === 'cancelled' || (task.approval && task.approval.state === 'rejected') ? 'task-rejected: the task was rejected'
        : s.status === 'expired' ? 'task-expired: the task expired' : '';
    const moved = (r) => String((r.doc.wake.payload && r.doc.wake.payload.target) || '') !== wakeMessage.targetIdOf(task.target);
    const gone = open.filter((r) => off || moved(r));
    if (gone.length) giveUp(task, gone, off || 'task-changed: the task wakes another conversation now');
    const left = open.filter((r) => !gone.includes(r));
    if (!left.length) { summarize(id); return; }
    /* Held, or with command tasks off, they are looked at again later, or at once when the task runs again. */
    if (s.status === 'paused' || s.status === 'pending' || !approvedNow(task)) {
      hold(id, left, s.status === 'paused' ? `paused: ${s.pausedReason || 'user'}` : 'approval-needed: the task waits for the user\'s approval');
      summarize(id);
      wakeAt.set(id, now() + limits.wakeRetryMs);
      return;
    }
    if (!cmdOn || (startsNew(task.target) && !newOn)) { wakeAt.set(id, now() + limits.wakeRetryMs); return; }
    /* An existing conversation takes one run or wake at a time; a new one is held back by the one the latest wake
       started, which the dispatch looks at (previous-running). */
    const key = startsNew(task.target) ? '' : task.target.key;
    if (key && ([...running.values()].some((r) => r.key === key) || [...waking.values()].some((w) => w.key === key))) return;
    if ([...running.values()].filter((r) => !r.command).length + waking.size >= limits.concurrent) return;
    const first = left[0].doc.wake.payload || {};
    sendWake(task, left.filter((r) => { const p = r.doc.wake.payload || {}; return p.note === first.note && p.target === first.target; }));
  }

  /* Sends the wakes `group` of task `task` as one message, the newest of them the one sent and the others merged into it. */
  function sendWake(task, group) {
    const id = task.id;
    const fresh0 = startsNew(task.target);
    /* A new conversation's key comes once it is started; the one the task's latest wake started holds the next back. */
    const started = fresh0 ? (store.state(id) || {}).wakeStarted : null;
    const previousKey = fresh0 ? String((Array.isArray(started) && started.length ? started[started.length - 1] : '') || '') : '';
    const key = fresh0 ? '' : task.target.key;
    const newest = group[group.length - 1];
    const newestId = newest.doc.runId;
    const w = { key, previousKey, runIds: group.map((r) => r.doc.runId), handed: false, sent: false, closed: false };
    waking.set(id, w);
    const here = () => !w.closed && !deleted.has(id) && !!store.task(id);
    const fresh = writeWakes(id, group, (x) => Object.assign(x, { state: 'pending', tries: (Number(x.tries) || 0) + 1 }));
    const message = wakeMessage.messageOf(fresh.map((r) => ({ payload: r.doc.wake.payload, logGone: !!(r.doc.command && r.doc.command.logGone) })));
    const view = Object.assign({}, task, { name: String((newest.doc.wake.payload && newest.doc.wake.payload.name) || task.name), prompt: message, trust: null });
    /* Written just before the message is handed over: a host that stops then counts it as sent. The answer false keeps
       the dispatch from handing it over: the wake was given up meanwhile. */
    const onHanding = () => {
      if (!here()) return false;
      w.handed = true;
      writeWakes(id, group, (x, doc) => Object.assign(x, { state: 'handing', handingAt: now(), mergedInto: doc.runId === newestId ? null : newestId }));
      return true;
    };
    const onSubmitted = () => { if (!w.sent && !deleted.has(id) && store.task(id)) { w.sent = true; sentNow(task, group, newestId, null); } };
    /* The new conversation a wake starts goes into the newest run's record at once, as a prompt run's does, and into
       the task's state, which keeps it once the record goes. */
    const onConversation = (k) => {
      const c = typeof k === 'string' ? k.slice(0, 200) : '';
      if (!c || !here()) return;
      w.key = c;
      patchState(id, (s) => { s.wakeStarted = (Array.isArray(s.wakeStarted) ? s.wakeStarted : []).filter((x) => x !== c).concat(c).slice(-WAKE_STARTED_MAX); });
      const rec = store.runsOfSlot(id, newest.slot).find((y) => y.n === newest.n);
      if (rec) { const doc = Object.assign({}, rec.doc, { conversationKey: c }); delete doc.format; delete doc.writer; store.putRun(id, rec.slot, rec.n, doc); emit(id); }
    };
    const minutes = Math.min(MAX_RUN_MINUTES, Math.max(1, Math.floor(Number(task.maxRunMinutes)) || DEFAULT_RUN_MINUTES));
    let limit = null;
    say(`task ${id}: sending ${group.length === 1 ? 'the result of its run' : `the results of ${group.length} runs`} to ${key || 'a new conversation'}`);
    /* An existing conversation targetGone() says is gone is not sent to; one it cannot tell of is. */
    const goneNow = async () => {
      if (fresh0) return false;
      try { return (await targetGone(task)) === true; } catch (_) { return false; }
    };
    new Promise((resolve) => {
      limit = timers.setTimeout(() => resolve({ outcome: 'timeout', reason: `timeout: the turn took longer than ${minutes} minutes`, late: true }), minutes * 60e3);
      if (limit && typeof limit.unref === 'function') limit.unref();
      Promise.resolve().then(goneNow)
        .then((gone) => (gone ? { outcome: 'skipped', reason: 'target-gone: its target conversation is not among this machine\'s conversations' }
          : dispatch(view, { runId: newestId, slot: newest.slot, catchUp: false, manual: false, prompt: message, target: task.target, wake: true, onHanding, onSubmitted,
            ...(fresh0 ? { previousKey, onConversation } : {}) }, deps.context)))
        .then(resolve, (e) => resolve({ outcome: 'failed', reason: `dispatch-error: ${String((e && e.message) || e).slice(0, 200)}` }));
    }).then((res) => { timers.clearTimeout(limit); wakeEnded(task, group, w, newestId, res); })
      .catch((e) => { say(`the wake of task ${id}: ${(e && e.stack) || e}`); w.closed = true; if (waking.get(id) === w) waking.delete(id); reckon(); pump(); });
  }

  /* The wakes `group` of task `task` were sent, as one message whose run is `newestId`: `reason` for one whose taking is
     not certain. The same result counted for each. */
  function sentNow(task, group, newestId, reason) {
    const at = now();
    const done = writeWakes(task.id, group, (x, doc) => (doc.runId === newestId ? Object.assign(x, { state: 'sent', sentAt: at, mergedInto: null, reason: reason || null })
      : Object.assign(x, { state: 'merged', sentAt: at, mergedInto: newestId, reason: reason || null })));
    patchState(task.id, (s) => {
      for (const r of done) {
        const k = r.doc.wake.payload && r.doc.wake.payload.resultKey;
        if (!k) continue;
        s.wakeRepeat = s.wakeRepeat && s.wakeRepeat.key === k ? { key: k, count: (Number(s.wakeRepeat.count) || 0) + 1 } : { key: k, count: 1 };
      }
    });
    summarize(task.id);
  }

  /* What became of the message the wakes `group` of task `task0` went in, `res` the dispatch's answer: the turn it
     started (sent), or where each goes now. */
  function wakeEnded(task0, group, w, newestId, res) {
    const id = task0.id;
    w.closed = true;
    if (waking.get(id) === w) waking.delete(id);
    const task = deleted.has(id) ? null : store.task(id);
    if (!task) { reckon(); pump(); return; }
    const r = res && typeof res === 'object' ? res : {};
    const outcome = OUTCOMES.includes(r.outcome) ? r.outcome : 'unknown';
    const reason = typeof r.reason === 'string' && r.reason ? r.reason.slice(0, 300) : null;
    const word = wordOf(reason);
    /* Handed over with no word of whether it was taken: counted as sent, at most once. */
    if (!w.sent && w.handed && ((outcome === 'unknown' && word === 'uncertain') || r.late)) {
      w.sent = true;
      sentNow(task, group, newestId, word === 'uncertain' ? reason : `uncertain: the conversation did not say within ${Math.round((Number(task.maxRunMinutes) || DEFAULT_RUN_MINUTES))} minutes whether it took the message`);
    }
    if (w.sent) {
      writeWakes(id, group.filter((x) => x.doc.runId === newestId), (x) => Object.assign(x, { outcome, reason: x.reason && wordOf(x.reason) === 'uncertain' ? x.reason : reason, summary: summaryOf(r.summary) }));
      patchState(id, (s) => {
        if (outcome === 'done' && !PAUSE_AT_ONCE.includes(word)) delete s.wakeFailures;
        else if (outcome === 'failed') countWake(id, s, `wake ${word || 'failed'}`);
        if (PAUSE_AT_ONCE.includes(word) && s.status === 'active') { s.status = 'paused'; s.pausedReason = word; }
      });
    } else if (word === 'target-gone') {
      /* The command goes on running at its times; only its results, which have nowhere to go, are given up. */
      giveUp(task, openWakes(id), reason);
    } else if (PAUSE_AT_ONCE.includes(word)) {
      hold(id, group, reason);
      pauseFor(id, word);
    } else {
      const later = WAKE_LATER.includes(word) || outcome === 'waiting-approval';
      writeWakes(id, group, (x) => Object.assign(x, { state: 'pending', mergedInto: null, reason: reason || `${outcome}: the conversation did not take the message` }));
      if (!later) patchState(id, (s) => { countWake(id, s, `wake ${word || outcome}`); });
      wakeAt.set(id, now() + limits.wakeRetryMs);
      if (word === 'turn-running' || outcome === 'waiting-approval') watchIdle(task.target.key || w.key, id);
      if (word === 'previous-running' && w.previousKey) watchIdle(w.previousKey, id);
      /* Each is given up once it is older than its expiry and this attempt did not send it. */
      const old = group.filter((x) => now() >= Number(x.doc.wake.expiresAt || 0));
      if (old.length) giveUp(task, old, `expired: it was not delivered within ${Math.round(limits.wakeExpiryMs / 3600e3)} hours; ${reason || outcome}`);
    }
    /* The conversations its wakes started past the latest KEEP_NEW go to be archived. */
    if (startsNew(task.target)) retire(id);
    /* A task paused or waiting meanwhile holds what is left at once. */
    const st = store.state(id);
    if (st && (st.status === 'paused' || st.status === 'pending')) wakeAt.set(id, 0);
    summarize(id);
    reckon();
    pump();
    arm();
  }

  /* Tries again, once conversation `key`'s turn has ended and settled, every wake that waits for it: those that go to
     it, and task `taskId`'s, whose new conversation it holds back. */
  const idleTasks = new Map();
  function watchIdle(key, taskId = '') {
    if (!key) return;
    if (taskId) (idleTasks.get(key) || idleTasks.set(key, new Set()).get(key)).add(taskId);
    if (typeof deps.onIdle !== 'function' || idleWatched.has(key)) return;
    idleWatched.add(key);
    try {
      deps.onIdle(key, () => {
        idleWatched.delete(key);
        const also = idleTasks.get(key) || new Set();
        idleTasks.delete(key);
        for (const id of wakeTasks) { const t = store.task(id); if ((t && t.target && t.target.key === key) || also.has(id)) wakeAt.set(id, 0); }
        pump();
      });
    } catch (e) { idleWatched.delete(key); say(`waiting for the end of the turn of ${key}: ${(e && e.message) || e}`); }
  }
  /* A window connected: every wake that waits is tried now. */
  function wakeWindows() {
    for (const id of wakeTasks) wakeAt.set(id, 0);
    pump();
  }

  /* ---------- requests ---------- */

  const refuse = (why) => ({ refused: String(why).slice(0, 300) });

  /* A target as the task keeps it. An existing conversation's may carry `title`, the title it had when a window made
     the task, which the windows show while no list names the conversation; it changes nothing the task does. */
  function cleanTarget(t) {
    if (!t || typeof t !== 'object') return null;
    /* A command that wakes no conversation. */
    if (t.kind === 'none') return { kind: 'none' };
    const cwd = text(t.cwd, 4096);
    if (cwd && !path.isAbsolute(cwd)) return null;
    if (t.kind === 'conversation') {
      const engine = text(t.engine, 40), sessionId = text(t.sessionId, 200), key = text(t.key, 260);
      if (!/^[a-z][a-z0-9-]*$/.test(engine) || !sessionId || key !== `${engine}:${sessionId}`) return null;
      const title = text(t.title, TITLE_MAX).trim();
      return { kind: 'conversation', key, engine, sessionId, cwd, ...(title ? { title } : {}) };
    }
    if (t.kind === 'new') {
      const engine = text(t.engine, 40);
      if (!/^[a-z][a-z0-9-]*$/.test(engine) || !cwd) return null;
      const st = t.settings && typeof t.settings === 'object' ? t.settings : {};
      return Object.assign({ kind: 'new', engine, cwd, settings: { model: text(st.model, 200), effort: text(st.effort, 40), permissionMode: text(st.permissionMode, 60) } },
        t.temporary === true ? { temporary: true } : {});
    }
    return null;
  }

  /* An every schedule keeps its start while its period stays; a new one starts now. */
  function cleanSchedule(sc, before) {
    if (!sc || typeof sc !== 'object') return null;
    if (sc.type === 'at') return { type: 'at', at: text(sc.at, 40) };
    if (sc.type === 'cron') return { type: 'cron', cron: text(sc.cron, 200).trim() };
    if (sc.type === 'every') {
      const minutes = Number(sc.minutes);
      const kept = before && before.type === 'every' && Number(before.minutes) === minutes && Number(before.from) > 0 ? Number(before.from) : 0;
      return { type: 'every', minutes, from: Number(sc.from) > 0 ? Number(sc.from) : kept || now() };
    }
    return { type: String(sc.type || '') };
  }

  /* A command task's command as the task keeps it, or { refused }. */
  function cleanCommand(c, before) {
    if (!c || typeof c !== 'object') return refuse('a command task needs its command: { line, cwd, timeoutMinutes }');
    const line = typeof c.line === 'string' ? c.line : '';
    if (!line.trim() || line.length > COMMAND_LINE_MAX) return refuse(`command: its line is 1 to ${COMMAND_LINE_MAX} characters`);
    if (/\u0000/.test(line)) return refuse('command: its line holds a NUL character');
    if (platform === 'win32' && /[\r\n]/.test(line)) return refuse('command: on Windows a command is one line; put several commands in a .cmd file');
    const cwd = typeof c.cwd === 'string' ? c.cwd : '';
    /* The host's own system's paths: a Windows host's on Windows. */
    const P = platform === 'win32' ? path.win32 : path.posix;
    if (platform === 'win32' && /^[\\/]{2}/.test(cwd)) return refuse('command: on Windows its folder is on a drive letter; cmd.exe cannot run in a network path');
    if (!cwd || !P.isAbsolute(cwd)) return refuse('command: its folder is an absolute path');
    const minutes = c.timeoutMinutes === undefined ? (before && before.timeoutMinutes) || COMMAND_MINUTES : c.timeoutMinutes;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > COMMAND_MINUTES_MAX) return refuse(`command: its time limit is a whole number of minutes from 1 to ${COMMAND_MINUTES_MAX}`);
    const origin = c.origin === 'model' ? 'model' : 'user';
    /* A model's command has the one shape (model-command.js); the program its approval pinned stays while its line and
       folder do. */
    if (origin === 'model') { const shape = modelCommand.shapeOf(line, { platform }); if (shape.refused) return shape; }
    const out = { line, cwd: P.resolve(cwd), timeoutMinutes: minutes, origin };
    if (origin === 'model' && before && before.origin === 'model' && before.program && before.line === out.line && before.cwd === out.cwd) out.program = before.program;
    return out;
  }

  /* The fields of `src` a task keeps, checked; { refused } when one is not valid. */
  function cleanFields(src, before) {
    const out = {};
    if ('command' in src) { out.command = cleanCommand(src.command, before && before.command); if (out.command.refused) return out.command; }
    if ('name' in src) { out.name = text(src.name, NAME_MAX * 2).trim(); if (!out.name || out.name.length > NAME_MAX) return refuse(`a name is 1 to ${NAME_MAX} characters`); }
    if ('prompt' in src) { out.prompt = typeof src.prompt === 'string' ? src.prompt : ''; if (!out.prompt.trim() || out.prompt.length > PROMPT_MAX) return refuse(`a prompt is 1 to ${PROMPT_MAX} characters`); }
    if ('target' in src) {
      out.target = cleanTarget(src.target);
      if (!out.target) return refuse('the target is neither an existing conversation (key, engine, sessionId) nor a new one in a folder');
      if (out.target.kind !== 'none' && !knownAgent(out.target.engine)) return refuse(`agent-unknown: ${JSON.stringify(out.target.engine)} is no agent this version of Agent Tower knows`);
      if (out.target.temporary === true && registry.byId(out.target.engine).deletes !== true) {
        return refuse(`temporary-unsupported: ${registry.labelOf(out.target.engine) || out.target.engine} cannot start temporary conversations`);
      }
    }
    if ('wake' in src) out.wake = src.wake && typeof src.wake === 'object' ? { when: text(src.wake.when, 20) } : null;
    if ('schedule' in src) out.schedule = cleanSchedule(src.schedule, before && before.schedule);
    if ('tz' in src) out.tz = text(src.tz, 64);
    if ('catchUp' in src) { if (typeof src.catchUp !== 'boolean') return refuse('catchUp is true or false'); out.catchUp = src.catchUp; }
    if ('whenClosed' in src) { if (typeof src.whenClosed !== 'boolean') return refuse('whenClosed is true or false'); out.whenClosed = src.whenClosed; }
    if ('expiresAt' in src) {
      if (src.expiresAt !== null && !(Number.isFinite(src.expiresAt) && src.expiresAt > 0)) return refuse('expiresAt is null or an instant');
      out.expiresAt = src.expiresAt;
    }
    if ('maxRunMinutes' in src) {
      if (!Number.isInteger(src.maxRunMinutes) || src.maxRunMinutes < 1 || src.maxRunMinutes > MAX_RUN_MINUTES) return refuse(`maxRunMinutes is a whole number from 1 to ${MAX_RUN_MINUTES}`);
      out.maxRunMinutes = src.maxRunMinutes;
    }
    /* `unasked`: the user confirmed that the new conversations of a task that starts them run every tool without
       asking (src/schedules/permission.js startsUnasked). */
    if ('permission' in src) out.permission = Object.assign({ recorded: text(src.permission && src.permission.recorded, 200) }, src.permission && src.permission.unasked === true ? { unasked: true } : {});
    if ('trust' in src) {
      const tr = src.trust;
      out.trust = tr && typeof tr === 'object' ? { trusted: tr.trusted === true, realPath: text(tr.realPath, 4096), at: Number(tr.at) || 0 } : null;
    }
    return out;
  }

  const kick = () => { tick(); };

  /* ---------- a model's requests ---------- */

  const byModel = (by) => !!by && by.kind === 'model';
  /* Why `by` names no conversation the host found, or ''. */
  const callerFault = (by) => (typeof by.key === 'string' && HOST_KEY.test(by.key) ? '' : 'caller: the request names no conversation as the one that made it');
  /* Whether `task` is one model conversation `k` made, and one it made or that sends to it. */
  const madeBy = (task, k) => !!task && !!task.createdBy && task.createdBy.kind === 'model' && task.createdBy.key === k;
  const ownBy = (task, k) => madeBy(task, k) || (!!task && !!task.target && task.target.key === k);
  const notYours = (src) => {
    const given = USERS_ONLY.filter((f) => f in src);
    return given.length ? `not-yours: only the user sets ${given.join(', ')}` : '';
  };
  const expiryFault = (src) => ('expiresAt' in src && src.expiresAt !== null && !(Number.isFinite(src.expiresAt) && src.expiresAt > now())
    ? 'expiry: a model\'s task ends at an instant still to come, or has no end (expiresAt null or left out)' : '');
  /* Why a model's task may not have `target`, or '': one that starts new conversations while those are turned off. */
  const targetFault = (target) => (startsNew(target) && store.enabled().newConversations !== true ? NEW_OFF : '');
  /* What the host found for a model's target, kept in the user's fields of its task. */
  const foundOf = (by) => Object.assign({ permission: Object.assign({ recorded: text(by.permission, 200) }, by.unasked === true ? { unasked: true } : {}) },
    by.trust && typeof by.trust === 'object' ? { trust: by.trust } : {});
  /* Why `schedule` would run more often than a model's task may, or ''. */
  function gapFault(schedule, tz) {
    const least = MODEL_LIMITS.minMinutes * 60e3;
    const fault = `too-often: a model's task runs at most every ${MODEL_LIMITS.minMinutes} minutes`;
    if (!schedule || schedule.type === 'at') return '';
    if (schedule.type === 'every') return Number(schedule.minutes) * 60e3 < least ? fault : '';
    const end = now() + MODEL_LIMITS.horizonDays * 24 * 3600e3;
    let at = time.nextSlot(schedule, tz, now());
    for (let n = 0; at && at < end && n < MODEL_LIMITS.horizonSlots; n++) {
      const next = time.nextSlot(schedule, tz, at);
      if (next && next - at < least) return fault;
      at = next;
    }
    return '';
  }
  /* How many tasks model conversation `k` made that may still run: not ended, and not stopped at its request. */
  function liveOf(k) {
    let n = 0;
    for (const id of store.ids()) {
      const task = store.task(id);
      if (!task || !task.createdBy || task.createdBy.kind !== 'model' || task.createdBy.key !== k) continue;
      const s = store.state(id) || {};
      if (ENDED.includes(s.status) || (s.status === 'paused' && s.pausedReason === 'model')) continue;
      n++;
    }
    return n;
  }

  function list(args, by = { kind: 'user' }) {
    const folder = args && typeof args.folder === 'string' && args.folder ? path.resolve(args.folder) : '';
    const model = byModel(by);
    if (model && callerFault(by)) return refuse(callerFault(by));
    switchesNow();
    const tasks = [];
    /* The days a one-time task stays, while tasks are removed after them. */
    const days = on ? store.enabled().removeOneTimeAfterDays : 0;
    const held = number();
    for (const id of store.ids()) {
      const task = store.task(id);
      if (!task || (model && !ownBy(task, by.key))) continue;
      const cwd = String((task.target && task.target.cwd) || '');
      if (folder && !(cwd === folder || cwd.startsWith(folder + path.sep))) continue;
      const stored = store.state(id);
      const readOnly = readOnlyOf(task, stored);
      const state = stored || blankState(id, approvedNow(task) ? 'active' : 'pending');
      const runs = store.runs(id);
      const lastRuns = runs.slice(-5).reverse().map((r) => r.doc);
      const unseen = runs.filter((r) => r.doc.seen !== true && r.doc.outcome !== 'dispatched').length;
      /* A one-time task whose run now is its run has no time to come. */
      const next = !readOnly && executable(task) && state.status === 'active' && !(oneShot(task) && Number(state.runNowSlot) > 0) ? time.upcoming(task, now(), 3) : [];
      const removeAt = readOnly ? 0 : removeAtOf(task, state, days);
      const since = running.has(id) && running.get(id).command && running.get(id).record ? Number(running.get(id).record.dispatchedAt) || 0 : 0;
      tasks.push({ task, state, number: held.get(id) || 0, lastRuns, unseen, readOnly, next, running: running.has(id), queued: queue.some((q) => q.id === id), ...(removeAt ? { removeAt } : {}),
        ...(waking.has(id) ? { waking: true } : {}),
        ...(since ? { runningSince: since } : {}) });
    }
    /* `kinds`: the kinds of task this host makes, for a window to offer only those; `commands` whether command tasks run;
       `wakes` what a command task may wake. */
    return { tasks, on, newConversations: newOn, commands: cmdOn, kinds: ['prompt', 'command'], wakes: ['none', 'conversation', 'new'], machine, ...(on ? { removeOneTimeAfterDays: days } : {}), ...(blockedWhy ? { blocked: blockedWhy } : {}),
      /* How many tasks Resume All would resume, for the user's list alone: a model's sees only its own tasks. */
      ...(model ? {} : { pausedAll: pausedByAll().length }) };
  }

  function create(args, by = { kind: 'user' }) {
    const src = args && args.task && typeof args.task === 'object' ? args.task : null;
    if (!src) return refuse('no task given');
    const model = byModel(by);
    if (src.kind !== undefined && src.kind !== 'prompt' && src.kind !== 'command') return refuse(`kind: there is no ${JSON.stringify(src.kind)} task`);
    if (src.kind === 'command') return createCommand(src, by);
    if ('command' in src) return refuse('command: only a task of kind command runs one');
    if ('wake' in src) return refuse('wake: only a task that runs a command wakes a conversation with its result');
    if (model) {
      const why = callerFault(by) || notYours(src) || expiryFault(src);
      if (why) return refuse(why);
    }
    /* A model's task keeps what the host found of its target, in the user's fields. */
    const found = model ? foundOf(by) : {};
    /* It runs while VS Code is closed unless told otherwise, where the host can do what it does then. */
    const fields = cleanFields(Object.assign({ catchUp: true, whenClosed: closedOk(src.target && typeof src.target === 'object' ? src.target : null), maxRunMinutes: DEFAULT_RUN_MINUTES, expiresAt: null,
      permission: { recorded: '' } }, src, found));
    if (fields.refused) return fields;
    for (const k of ['name', 'prompt', 'target', 'schedule', 'tz']) if (!(k in fields)) return refuse(`a task needs its ${k}`);
    if (fields.whenClosed === true && !closedOk(fields.target)) return refuse(closedWhy(fields.target));
    const bad = time.checkSchedule(fields.schedule, fields.tz);
    if (bad) return refuse(bad);
    if (model) {
      const why = targetFault(fields.target) || gapFault(fields.schedule, fields.tz)
        || (liveOf(by.key) >= MODEL_LIMITS.perConversation ? `limit: a conversation has at most ${MODEL_LIMITS.perConversation} tasks of its own that may still run` : '');
      if (why) return refuse(why);
    }
    const t = now();
    let id = '';
    do { id = crypto.randomBytes(6).toString('hex'); } while (store.task(id));
    /* The tasks that hold none are numbered first, so that the new one comes after them. */
    const taken = new Set(number().values());
    const byTitle = model ? text(by.title, TITLE_MAX * 2).replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) : '';
    const task = Object.assign({ id, number: leastFree(taken), revision: 1, name: fields.name, machine, machineLabel }, fields, {
      createdBy: model ? Object.assign({ kind: 'model', key: text(by.key, 260) }, byTitle ? { title: byTitle } : {}) : { kind: 'user' },
      approval: model ? { state: 'pending', revision: 1, at: 0 } : { state: 'approved', revision: 1, at: t },
      trust: fields.trust || null, createdAt: t, updatedAt: t });
    const s = blankState(id, model ? 'pending' : 'active', model ? 'approval-needed' : null);
    s.nextDueAt = time.nextSlot(task.schedule, task.tz, t, { anchor: t });
    if (!s.nextDueAt && oneShot(task)) return refuse('that time has passed');
    const why = store.ready();
    if (why) return refuse(why);
    store.putTask(task);
    writeState(id, s);
    say(`task ${id} made by the ${model ? 'model' : 'user'}`);
    emit(id);
    reckon();
    kick();
    return { id };
  }

  /* Why command task `task` is not one this version makes, or '': it wakes no conversation and has no message, or wakes
     an existing one or a new one each time when it fails, prints something or every time, with a message before the
     result. */
  function wakeFault(task) {
    const t = task.target || {};
    if (t.kind === 'none') return String(task.prompt || '').trim() ? 'prompt: a command that wakes no conversation has no message' : '';
    if (t.kind !== 'conversation' && t.kind !== 'new') return 'wake-unsupported: this version of Agent Tower runs a command that wakes no conversation, an existing one or a new one';
    if (!WAKE_WHEN.includes(task.wake && task.wake.when)) return `wake: it wakes the conversation when the command fails, prints something, or every time (${WAKE_WHEN.join(', ')})`;
    const note = String(task.prompt || '');
    if (!note.trim() || note.length > NOTE_MAX) return `prompt: the message before the result is 1 to ${NOTE_MAX} characters`;
    return '';
  }
  /* Command task `task` with what follows from what it wakes: its needs, and no wake or message when it wakes nobody. */
  function wakeShaped(task) {
    if (task.target && (task.target.kind === 'conversation' || task.target.kind === 'new')) {
      task.needs = [task.target.kind === 'new' ? 'wake-new' : 'wake-conversation', ...(task.command && task.command.origin === 'model' ? ['model-command'] : [])];
      if (!task.wake) task.wake = { when: 'failure' };
    } else { delete task.needs; delete task.wake; task.prompt = ''; }
    return task;
  }

  /* A new task that runs a command, waking no conversation, an existing one or a new one each time. A model's wakes a
     conversation, its command of the one shape (model-command.js), and waits for the user's approval as a model's task
     that sends a prompt does, held to the same limits; the host has found its target, the folder's trust and the
     conversation's mode (`by`). */
  function createCommand(src, by) {
    const model = byModel(by);
    if (model) {
      const why = callerFault(by) || notYours(src) || expiryFault(src)
        || (store.enabled().commands !== true ? 'command-off: tasks that run a command are turned off (agentTower.chat.scheduledCommands)' : '')
        || (!src.target || src.target.kind === 'none' ? 'wake: a model\'s command task wakes a conversation with its result; give no command for a task that wakes nobody' : '');
      if (why) return refuse(why);
    }
    const target = src.target === undefined ? { kind: 'none' } : src.target;
    if (!target || !['none', 'conversation', 'new'].includes(target.kind)) return refuse('wake-unsupported: this version of Agent Tower runs a command that wakes no conversation, an existing one or a new one');
    const note = typeof src.prompt === 'string' ? src.prompt : '';
    if (target.kind === 'none' && note.trim()) return refuse('prompt: a command that wakes no conversation has no message');
    const given = Object.assign({}, src);
    for (const k of ['prompt', 'kind', 'needs']) delete given[k];
    const found = model ? foundOf(by) : {};
    const fields = cleanFields(Object.assign({ catchUp: true, whenClosed: true, maxRunMinutes: DEFAULT_RUN_MINUTES, expiresAt: null, permission: { recorded: '' } },
      given, found, { target, command: Object.assign({}, src.command, { origin: model ? 'model' : 'user' }) }));
    if (fields.refused) return fields;
    for (const k of ['name', 'command', 'schedule', 'tz']) if (!(k in fields)) return refuse(`a task needs its ${k}`);
    const bad = time.checkSchedule(fields.schedule, fields.tz);
    if (bad) return refuse(bad);
    if (model) {
      const why = targetFault(fields.target) || gapFault(fields.schedule, fields.tz)
        || (liveOf(by.key) >= MODEL_LIMITS.perConversation ? `limit: a conversation has at most ${MODEL_LIMITS.perConversation} tasks of its own that may still run` : '');
      if (why) return refuse(why);
    }
    const t = now();
    let id = '';
    do { id = crypto.randomBytes(6).toString('hex'); } while (store.task(id));
    const taken = new Set(number().values());
    const byTitle = model ? text(by.title, TITLE_MAX * 2).replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) : '';
    const task = wakeShaped(Object.assign({ id, kind: 'command', number: leastFree(taken), revision: 1, name: fields.name, machine, machineLabel }, fields, { prompt: note,
      createdBy: model ? Object.assign({ kind: 'model', key: text(by.key, 260) }, byTitle ? { title: byTitle } : {}) : { kind: 'user' },
      approval: model ? { state: 'pending', revision: 1, at: 0 } : { state: 'approved', revision: 1, at: t, command: modelCommand.hashOf(fields.command) },
      trust: fields.trust || null, createdAt: t, updatedAt: t }));
    const why0 = wakeFault(task);
    if (why0) return refuse(why0);
    const s = blankState(id, model ? 'pending' : 'active', model ? 'approval-needed' : null);
    s.nextDueAt = time.nextSlot(task.schedule, task.tz, t, { anchor: t });
    if (!s.nextDueAt && oneShot(task)) return refuse('that time has passed');
    const why = store.ready();
    if (why) return refuse(why);
    store.putTask(task);
    writeState(id, s);
    const whom = wakesConversation(task) ? task.target.key : `a new ${task.target.temporary === true ? 'temporary ' : ''}conversation in ${task.target.cwd}`;
    say(`task ${id}, a command${wakesAgent(task) ? ` that wakes ${whom} when it ${task.wake.when === 'failure' ? 'fails' : task.wake.when === 'output' ? 'prints something' : 'runs'}` : ''}, made by the ${model ? 'model' : 'user'}`);
    emit(id);
    reckon();
    kick();
    return { id };
  }

  function update(args, by = { kind: 'user' }) {
    const id = String((args && args.id) || '');
    const model = byModel(by);
    if (model && callerFault(by)) return refuse(callerFault(by));
    const before = store.task(id);
    if (!before || (model && !ownBy(before, by.key))) return refuse('there is no such task');
    const stored = store.state(id);
    const ro = readOnlyOf(before, stored);
    if (ro) return refuse(`${ro}: the task cannot be changed here`);
    if (!args || args.revision !== before.revision) return { conflict: before.revision };
    const patch = args.patch && typeof args.patch === 'object' ? args.patch : {};
    if ('kind' in patch && (patch.kind === 'command') !== isCommand(before)) return refuse('kind-fixed: a task keeps its kind; make a new task to change it');
    if ('kind' in patch) delete patch.kind;
    if ('command' in patch && !isCommand(before)) return refuse('kind-fixed: a task keeps its kind; make a new task to change it');
    if ('wake' in patch && !isCommand(before)) return refuse('wake: only a task that runs a command wakes a conversation with its result');
    /* A command task's message before the result is checked once what it wakes is known. */
    let note;
    if (isCommand(before)) {
      if (model && store.enabled().commands !== true) return refuse('command-off: tasks that run a command are turned off (agentTower.chat.scheduledCommands)');
      if (model && 'target' in patch && (!patch.target || patch.target.kind === 'none')) return refuse('wake: a model\'s command task wakes a conversation with its result');
      if ('target' in patch && !(patch.target && ['none', 'conversation', 'new'].includes(patch.target.kind))) return refuse('wake-unsupported: this version of Agent Tower runs a command that wakes no conversation, an existing one or a new one');
      if ('prompt' in patch) { note = typeof patch.prompt === 'string' ? patch.prompt : ''; delete patch.prompt; }
      /* Who changes the command's line or folder makes it theirs: the user's is no longer held to its approved files, a
         model's is of the one shape and is. A change of its time limit alone leaves it whose it was. */
      if ('command' in patch) {
        const c = Object.assign({}, before.command, patch.command);
        const mine = c.line !== before.command.line || c.cwd !== before.command.cwd;
        patch.command = Object.assign(c, { origin: mine ? (model ? 'model' : 'user') : before.command.origin === 'model' ? 'model' : 'user' });
        if (patch.command.origin === 'user') delete patch.command.program;
      }
    }
    const unknown = Object.keys(patch).filter((k) => !PATCHABLE.includes(k));
    if (unknown.length) return refuse(`these fields cannot be changed: ${unknown.join(', ')}`);
    if (model) {
      const why = notYours(patch) || expiryFault(patch);
      if (why) return refuse(why);
    }
    const fields = cleanFields(patch, before);
    if (fields.refused) return fields;
    const task = Object.assign({}, before, fields);
    delete task.format; delete task.writer;
    if (isCommand(task)) {
      if (note !== undefined) task.prompt = note;
      const keepNote = task.target && task.target.kind === 'none' && note !== undefined && note.trim();
      wakeShaped(task);
      if (keepNote) task.prompt = note;
      const why = wakeFault(task);
      if (why) return refuse(why);
    }
    const bad = time.checkSchedule(task.schedule, task.tz);
    if (bad) return refuse(bad);
    /* Running while VS Code is closed is asked for only of an agent whose conversations can be continued then; a task
       whose target changes to another agent's conversation follows what that one can do. */
    if (fields.whenClosed === true && !closedOkTask(task)) return refuse(closedWhy(task.target));
    if ('target' in fields && !('whenClosed' in fields) && task.whenClosed !== false && !closedOkTask(task)) task.whenClosed = false;
    if (model) {
      const why = ('target' in fields ? targetFault(fields.target) : '') || ('schedule' in fields ? gapFault(task.schedule, task.tz) : '');
      if (why) return refuse(why);
      /* A model's task sent somewhere else keeps what the host found of its new target, as its new task does. */
      if ('target' in fields && !same(acting(before.target), acting(task.target))) Object.assign(task, foundOf(by));
    }
    const behaves = BEHAVIOR.some((k) => (k === 'target' ? !same(acting(before.target), acting(task.target)) : !same(before[k], task[k])));
    const t = now();
    if (behaves) {
      task.revision = before.revision + 1;
      /* The user's change is approved as made; of a model's command that waits for the files its approval holds, or
         whose line or folder it changed, the user still approves the files (approve()). */
      const files = isCommand(task) && task.command.origin === 'model';
      const keeps = files && before.command && before.command.origin === 'model' && !!(before.approval && Array.isArray(before.approval.fingerprint))
        && before.command.line === task.command.line && before.command.cwd === task.command.cwd;
      task.approval = model || (files && !keeps) ? Object.assign({ state: 'pending', revision: task.revision, at: 0 }, isCommand(task) && before.approval && before.approval.again ? { again: true } : {})
        : Object.assign({ state: 'approved', revision: task.revision, at: t }, isCommand(task) ? { command: modelCommand.hashOf(task.command) } : {}, keeps ? { fingerprint: before.approval.fingerprint } : {});
    }
    task.updatedAt = t;
    store.putTask(task);
    const s = plainState(stored || blankState(id));
    if (behaves) {
      const was = s.status;
      dropQueued(id, model ? 'approval-needed: the task changed and waits for approval' : null);
      /* A task the user paused stays paused; its approval waits all the same. */
      const waits = task.approval.state === 'pending';
      if (waits && !['cancelled', 'paused'].includes(s.status)) { if (s.status !== 'pending' || !String(s.pausedReason || '').startsWith('script-changed')) { s.status = 'pending'; s.pausedReason = 'approval-needed'; } } else if (!waits && s.status === 'pending') { s.status = 'active'; s.pausedReason = null; }
      /* A task that ran its course runs again once its time or expiry is changed to one still to come. */
      if (['done', 'missed', 'expired'].includes(s.status) && !(task.expiresAt && t >= task.expiresAt)) { s.status = model ? 'pending' : 'active'; s.pausedReason = model ? 'approval-needed' : null; }
      /* A run now that has not gone is not its run any more: the task has its time again. */
      const ranNow = Number(s.runNowSlot) > 0 && s.status === was && (running.has(id) || store.runsOfSlot(id, Number(s.runNowSlot)).some(went));
      const dropRunNow = Number(s.runNowSlot) > 0 && !ranNow;
      if (dropRunNow) delete s.runNowSlot;
      if (!same(before.schedule, task.schedule) || !same(before.tz, task.tz) || s.status !== was || dropRunNow) {
        s.nextDueAt = time.nextSlot(task.schedule, task.tz, t, { anchor: anchorOf(task) });
        if (!s.nextDueAt && oneShot(task) && s.status === 'active') s.status = 'missed';
      }
    }
    writeState(id, s);
    /* Its wakes are looked at again at once: one for a conversation it no longer wakes is given up. */
    if (wakeTasks.has(id)) wakeAt.set(id, 0);
    emit(id);
    reckon();
    kick();
    return { revision: task.revision };
  }

  /* A model's delete of a task that sends to its conversation `by` and that it did not make: an active or waiting task
     is paused for its conversation (pausedReason `model`) and kept, with the ask of the user in its state; `waitsForUser`
     whether the task waits for the user's answer now. */
  function stopFor(id, by) {
    let asking = false;
    const r = change({ id }, (s, task) => {
      if (s.status !== 'active' && s.status !== 'pending') return null;
      s.ask = { by: text(by.key, 260), at: now(), from: s.status };
      s.status = 'paused';
      s.pausedReason = 'model';
      dropQueued(task.id);
      asking = true;
      return null;
    });
    if (!r.state) return r;
    if (asking && typeof deps.onAsk === 'function') { try { deps.onAsk(id); } catch (e) { say(`asking the user about task ${id}: ${(e && e.message) || e}`); } }
    return { stopped: true, state: r.state, waitsForUser: waitsAsk(r.state) };
  }

  /* Whether state `s` is of a task paused at its conversation's request that waits for the user's answer. */
  const waitsAsk = (s) => !!s && s.status === 'paused' && s.pausedReason === 'model' && !!s.ask && typeof s.ask === 'object' && Number(s.ask.at) > 0;
  /* The tasks a model asked to delete whose ask no window has shown yet, for a window to ask the user: { id, number,
     name, key (the conversation that asked), at, from (the status the task had), target }. */
  function asks() {
    const held = holders(allTasks());
    const out = [];
    for (const id of store.ids()) {
      const task = deleted.has(id) ? null : store.task(id);
      const s = task ? store.state(id) : null;
      if (!task || !waitsAsk(s) || s.ask.shown === true || readOnlyOf(task, s)) continue;
      out.push({ id, number: held.get(id) || 0, name: task.name, key: String(s.ask.by || ''), at: Number(s.ask.at), from: String(s.ask.from || ''), target: task.target });
    }
    return out;
  }
  /* A window showed the ask of task `id` made at `at`: true when that marked it. */
  function asked(id, at) {
    const s = store.state(String(id || ''));
    if (!waitsAsk(s) || s.ask.shown === true || Number(s.ask.at) !== Number(at)) return false;
    return !!patchState(String(id), (x) => { x.ask = Object.assign({}, x.ask, { shown: true }); });
  }
  /* The user's Keep in that ask: the task back as resume() puts it; one not paused at its conversation's request is left
     as it is. */
  function keep(args) {
    const id = String((args && args.id) || '');
    if (!store.task(id)) return refuse('there is no such task');
    const s = store.state(id);
    return s && s.status === 'paused' && s.pausedReason === 'model' ? resume({ id }) : { state: plainState(s || blankState(id)) };
  }

  /* The user's delete, and the one that removes a one-time task some days after it ended, which passes `archive` false
     and `why` for the log. */
  function remove(args, by = { kind: 'user' }, { archive = true, why = 'removed' } = {}) {
    const id = String((args && args.id) || '');
    if (byModel(by)) {
      if (callerFault(by)) return refuse(callerFault(by));
      const mine = store.task(id);
      if (!ownBy(mine, by.key)) return refuse('there is no such task');
      /* A task its conversation made goes as the user's Delete removes it; one that only sends to it is stopped. */
      return madeBy(mine, by.key) ? remove({ id }, { kind: 'user' }, { why: 'removed at the request of the conversation that made it' }) : stopFor(id, by);
    }
    const task = store.task(id);
    if (!task) return { deleted: true };
    const ro = readOnlyOf(task, store.state(id));
    if (ro) return refuse(`${ro}: the task cannot be removed here`);
    dropQueued(id);
    wakeTasks.delete(id);
    wakeAt.delete(id);
    /* The conversations it started are archived, once none of them runs (src/agent-host/schedules.js). */
    if (archive && startsNew(task.target)) retire(id, true);
    const commandRuns = !!(running.get(id) && running.get(id).command);
    if (running.has(id)) deleted.add(id);
    /* A command still under way keeps its claim folder, marked, for its keeper to end in. */
    store.remove(id, commandRuns ? { keepClaim: true } : {});
    if (commandRuns) { try { require('./store').writeJson(path.join(store.paths.runningOf(id), 'deleted.json'), { format: 1, at: now() }); } catch (e) { say(`marking the claim of task ${id} as removed: ${(e && e.message) || e}`); } }
    say(`task ${id} ${why}`);
    /* What else goes with it is the host's: the temporary conversations of a task that starts one (schedules.js). */
    if (typeof deps.onRemoved === 'function') { try { deps.onRemoved(task, { archive, why }); } catch (e) { say(`task ${id} removed: ${(e && e.message) || e}`); } }
    emit(id);
    reckon();
    return { deleted: true };
  }

  /* Changes the state of task `id` by fn(s, task), which returns a refusal or nothing. */
  function change(args, fn) {
    const id = String((args && args.id) || '');
    const task = store.task(id);
    if (!task) return refuse('there is no such task');
    const stored = store.state(id);
    const ro = readOnlyOf(task, stored);
    if (ro) return refuse(`${ro}: the task cannot be changed here`);
    const s = plainState(stored || blankState(id));
    const no = fn(s, task);
    if (no) return no;
    writeState(id, s);
    emit(id);
    reckon();
    kick();
    return { state: s };
  }

  /* A task's own Pause; Pause All's marks the task as one of its own (`batch`, pauseAll()). */
  const pauseWith = (args, batch) => change(args, (s, task) => {
    if (s.status !== 'active') return null;
    s.status = 'paused';
    s.pausedReason = 'user';
    if (batch) s.pausedAll = batch; else delete s.pausedAll;
    dropQueued(task.id);
    return null;
  });
  const pause = (args) => pauseWith(args, 0);

  const resume = (args) => change(args, (s, task) => {
    if (s.status !== 'paused') return null;
    delete s.pausedAll;
    const why = wordOf(s.pausedReason);
    if (String(s.pausedReason || '').startsWith('failures')) s.failures = { class: null, count: 0 };
    /* The wakes held go as soon as it runs again, their failures counted from none. */
    delete s.wakeFailures;
    if (wakeTasks.has(task.id)) wakeAt.set(task.id, 0);
    s.pausedReason = approvedNow(task) ? null : 'approval-needed';
    s.status = approvedNow(task) ? 'active' : 'pending';
    delete s.retrySlot;
    delete s.ask;
    /* A one-time task run now while paused: done once that run went, waiting while it waits or runs, else its time again. */
    if (oneShot(task) && Number(s.runNowSlot) > 0) {
      if (store.runsOfSlot(task.id, Number(s.runNowSlot)).some(went)) { s.status = 'done'; s.nextDueAt = 0; return null; }
      if (inFlight(task.id)) { s.nextDueAt = 0; return null; }
      delete s.runNowSlot;
    }
    /* A one-time task paused because its run could not go has its slot again: run at its time, or caught up or
       discarded once that time has gone (advance()); one whose run went is done. */
    if (oneShot(task) && PAUSE_AT_ONCE.includes(why)) {
      const slot = time.nextSlot(task.schedule, task.tz, 0);
      if (slot && store.runsOfSlot(task.id, slot).some(went)) { s.status = 'done'; s.nextDueAt = 0; return null; }
      if (slot) { s.nextDueAt = slot; s.retrySlot = slot; return null; }
    }
    /* The slots that went by while it was paused are not run. */
    s.nextDueAt = time.nextSlot(task.schedule, task.tz, now(), { anchor: anchorOf(task) });
    if (!s.nextDueAt && oneShot(task) && s.status === 'active') s.status = 'missed';
    return null;
  });

  function runNow(args) {
    const id = String((args && args.id) || '');
    const task = store.task(id);
    if (!task) return refuse('there is no such task');
    const stored = store.state(id);
    const s = plainState(stored || blankState(id));
    switchesNow();
    const why = startWhy(task, s, { manual: true });
    if (why) return refuse(why);
    if (inFlight(id)) return refuse('busy: a run of this task is under way or waiting');
    let slot = now();
    while (store.runsOfSlot(id, slot).length) slot += 1;
    /* A one-time task's run now is its one run: its time is let go for it. */
    const once = oneShot(task) && (s.status === 'active' || s.status === 'paused');
    if (once) {
      s.runNowSlot = slot;
      s.nextDueAt = 0;
      delete s.retrySlot;
      writeState(id, s);
      emit(id);
    }
    offer(task, s, slot, { manual: true, once });
    reckon();
    pump();
    return { runId: `${id}-${slot}` };
  }

  /* The user's answer to revision `args.revision` of a task. A command task's approval names the hash of the command the
     window showed (args.command, model-command.js hashOf), which a window that shows no command does not; a model's
     command's the files the host found now (args.found: { program, fingerprint }, src/agent-host/schedules.js, after
     comparing them with those the window showed), which the approval keeps and its runs are held to. */
  function decide(args, approve) {
    const id = String((args && args.id) || '');
    const task = store.task(id);
    if (!task) return refuse('there is no such task');
    const ro = readOnlyOf(task, store.state(id));
    if (ro) return refuse(`${ro}: the task cannot be changed here`);
    if (!args || args.revision !== task.revision) return { conflict: task.revision };
    const files = approve && isCommand(task) && task.command && task.command.origin === 'model';
    if (approve && isCommand(task)) {
      if (typeof args.command !== 'string' || !args.command) return refuse('window-old: this window shows no command; update Agent Tower in it to approve a task that runs one');
      if (args.command !== modelCommand.hashOf(task.command)) return { conflict: task.revision };
      if (files && !(args.found && args.found.program && Array.isArray(args.found.fingerprint))) return refuse('window-old: the files of a model\'s command were not looked at; update Agent Tower in this window to approve it');
    }
    const approval = Object.assign({ state: approve ? 'approved' : 'rejected', revision: task.revision, at: now() }, isCommand(task) && approve ? { command: args.command } : {},
      files ? { fingerprint: args.found.fingerprint } : {});
    const next = Object.assign({}, task, { approval }, files ? { command: Object.assign({}, task.command, { program: args.found.program }) } : {});
    delete next.format; delete next.writer;
    store.putTask(next);
    if (wakeTasks.has(id)) wakeAt.set(id, 0);
    return change({ id }, (s) => {
      if (approve) {
        if (s.status === 'pending' || s.status === 'cancelled') {
          s.status = 'active';
          s.pausedReason = null;
          s.nextDueAt = oneShot(next) && Number(s.retrySlot) > 0 ? Number(s.retrySlot) : time.nextSlot(next.schedule, next.tz, now(), { anchor: anchorOf(next) });
          if (!s.nextDueAt && oneShot(next)) s.status = 'missed';
        }
      } else {
        dropQueued(id);
        s.status = 'cancelled';
        s.pausedReason = null;
        s.nextDueAt = 0;
      }
      return null;
    });
  }

  /* The tasks of this machine this host changes, with their states: [{ id, task, s }]. */
  const ownStates = () => store.ids().map((id) => ({ id, task: store.task(id), s: store.state(id) })).filter((x) => x.task && x.s && !readOnlyOf(x.task, x.s));
  /* The ids of the tasks the last Pause All paused that are paused so still: paused by the user, with its mark. */
  const pausedByAll = () => ownStates().filter((x) => x.s.status === 'paused' && wordOf(x.s.pausedReason) === 'user' && Number(x.s.pausedAll) > 0).map((x) => x.id);

  /* Pauses every active task of this machine, each marked in its state as this Pause All's (`pausedAll`, its time), and
     takes the mark off the tasks an earlier one paused, so that only the last Pause All's tasks have it. */
  function pauseAll() {
    const batch = Math.max(1, now());
    for (const x of ownStates()) {
      if (!('pausedAll' in x.s)) continue;
      const s = plainState(x.s);
      delete s.pausedAll;
      writeState(x.id, s);
      emit(x.id);
    }
    let paused = 0;
    for (const x of ownStates()) {
      if (x.s.status !== 'active') continue;
      const r = pauseWith({ id: x.id }, batch);
      if (r && r.state && r.state.status === 'paused') paused++;
    }
    return { paused };
  }

  /* Resumes the tasks the last Pause All paused that are still paused so, as each one's Resume does. */
  function resumeAll() {
    let resumed = 0;
    for (const id of pausedByAll()) {
      const r = resume({ id });
      if (r && r.state && r.state.status !== 'paused') resumed++;
    }
    return { resumed };
  }

  /* Keeps `mode` as task `id`'s permission mode when its revision `revision` has none: the mode its first run found, for
     a task made while the mode could not be read. No new revision: what the task does is what the user approved. */
  function notePermission(id, revision, mode) {
    const task = store.task(String(id || ''));
    const m = typeof mode === 'string' ? mode.slice(0, 200) : '';
    if (!task || !m || task.revision !== revision || readOnlyOf(task, store.state(task.id)) || (task.permission && task.permission.recorded)) return false;
    const next = Object.assign({}, task, { permission: Object.assign({}, task.permission, { recorded: m }) });
    delete next.format; delete next.writer;
    store.putTask(next);
    emit(task.id);
    return true;
  }

  function markSeen(args) {
    const id = String((args && args.id) || '');
    const want = new Set(Array.isArray(args && args.runIds) ? args.runIds.map(String) : []);
    const task = store.task(id);
    if (!task || readOnlyOf(task, store.state(id)) || !want.size) return {};
    let n = 0;
    for (const r of store.runs(id)) {
      if (!want.has(String(r.doc.runId)) || r.doc.seen === true) continue;
      const doc = Object.assign({}, r.doc, { seen: true });
      delete doc.format; delete doc.writer;
      store.putRun(id, r.slot, r.n, doc);
      n++;
    }
    if (n) emit(id);
    return {};
  }

  /* Marks the runs `runIds` of task `id` as told to the user at once, for the summary not to tell them again. */
  function markTold(args) {
    const id = String((args && args.id) || '');
    const want = new Set(Array.isArray(args && args.runIds) ? args.runIds.map(String) : []);
    const task = store.task(id);
    if (!task || readOnlyOf(task, store.state(id)) || !want.size) return {};
    for (const r of store.runs(id)) {
      if (!want.has(String(r.doc.runId)) || r.doc.told === true) continue;
      const doc = Object.assign({}, r.doc, { told: true });
      delete doc.format; delete doc.writer;
      store.putRun(id, r.slot, r.n, doc);
    }
    emit(id);
    return {};
  }

  function retitle(args) {
    const id = String((args && args.id) || '');
    const task = store.task(id);
    if (!task) return refuse('there is no such task');
    const ro = readOnlyOf(task, store.state(id));
    if (ro) return refuse(`${ro}: the task cannot be changed here`);
    if (!task.target || task.target.kind !== 'conversation') return refuse('its target is not an existing conversation');
    const title = text(args.title, TITLE_MAX * 2).replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
    if (!title) return refuse('no title was given');
    if (title === task.target.title) return { title };
    const next = Object.assign({}, task, { target: Object.assign({}, task.target, { title }) });
    delete next.format; delete next.writer;
    store.putTask(next);
    emit(id);
    return { title };
  }

  /* Page `page` of task `id`'s history, the page numbers standing on `anchor` runs (0 for all there are), with the
     task, its number as the list gives it, and whether a run of it is under way. */
  function history(args) {
    const id = String((args && args.id) || '');
    const task = store.task(id);
    if (!task) return refuse('there is no such task');
    const page = Number.isSafeInteger(args.page) && args.page > 0 ? args.page : 1;
    const anchor = Number.isSafeInteger(args.anchor) && args.anchor > 0 ? args.anchor : 0;
    return Object.assign({ task, number: holders(allTasks()).get(id) || 0, running: running.has(id) || queue.some((q) => q.id === id) }, store.history(id, { page, anchor }));
  }

  function start() {
    if (started) return;
    started = true;
    try { recover(); } catch (e) { say(`looking at what an earlier host left: ${(e && e.message) || e}`); }
    tick();
  }

  /* No run starts after this; those under way end as they will, and those waiting are skipped: their slots are behind
     the states already, so the next host would not run them either. */
  function stop() {
    if (stopped) return;
    stopped = true;
    if (timer) { timers.clearTimeout(timer); timer = null; }
    for (const q of queue.splice(0)) {
      try {
        const r = note(q.id, q.slot, 'skipped', 'host-stopped: the conversation host stopped before its turn came', q.extra);
        patchState(q.id, (s, task) => { s.lastRun = lastOf(r); if (endsOnce(task, s, q)) s.status = 'missed'; });
      } catch (e) { say(`recording the run of task ${q.id} left in the queue: ${(e && e.message) || e}`); }
    }
  }

  const guard = (fn) => (...a) => { try { return fn(...a); } catch (e) { say(`a request: ${(e && e.stack) || e}`); return refuse(String((e && e.message) || e)); } };

  return {
    start,
    stop,
    tick,
    holdsHost: () => holding,
    wantsEntry: () => wanting,
    notePermission,
    setDispatch(fn) { dispatch = typeof fn === 'function' ? fn : stubDispatch; },
    list: guard(list),
    create: guard(create),
    update: guard(update),
    remove: guard(remove),
    pause: guard(pause),
    resume: guard(resume),
    keep: guard(keep),
    asks: () => { try { return asks(); } catch (e) { say(`the asks of the user: ${(e && e.message) || e}`); return []; } },
    asked: (id, at) => { try { return asked(id, at); } catch (e) { say(`marking the ask of task ${id} shown: ${(e && e.message) || e}`); return false; } },
    runNow: guard(runNow),
    approve: guard((a) => decide(a, true)),
    reject: guard((a) => decide(a, false)),
    pauseAll: guard(pauseAll),
    resumeAll: guard(resumeAll),
    markSeen: guard(markSeen),
    markTold: guard(markTold),
    stopRun: guard((a) => stopRun(a, 'stop-run')),
    stopCommands: guard((a) => ({ stopping: stopCommands(String((a && a.reason) || 'user-stop')) })),
    settled: (ids, ms) => settled(Array.isArray(ids) ? ids.map(String) : [], Number(ms) > 0 ? Number(ms) : 20000),
    commandRuns: () => [...running].filter(([, r]) => r.command).map(([id]) => id),
    wakeWindows: () => { try { wakeWindows(); } catch (e) { say(`the wakes, a window connected: ${(e && e.message) || e}`); } },
    history: guard(history),
    retitle: guard(retitle),
    /* For the checks. */
    running: () => [...running.keys()],
    queued: () => queue.map((q) => ({ id: q.id, slot: q.slot })),
    waking: () => [...waking.keys()],
  };
}

module.exports = { createScheduler, summaryOf, stubDispatch, LIMITS, STATUSES, BEHAVIOR, PATCHABLE, PAUSE_AT_ONCE, MODEL_LIMITS, USERS_ONLY, WAKE_WHEN, NOTE_MAX, NEW_OFF };
