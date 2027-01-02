// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled tasks, as a module of the conversation host (host.js deps.modules, beside modules.js): the core of
 * src/schedules/scheduler.js over the files of src/schedules/store.js, run whenever the host runs and the windows' switch
 * is on (<base>/schedules/enabled.json, which a window writes from agentTower.chat.scheduledTasks and
 * agentTower.chat.runInBackground). Unlike modules.js it does not wait for a window's 'modules.run'.
 *
 * Requests (module-api.js handle), each made by the user through a window:
 *
 *   schedules.list { folder? }            { tasks: [{ task, state, lastRuns, unseen, readOnly, next, running, queued }],
 *                                         on, machine }: `lastRuns` the latest five records, newest first; `unseen`
 *                                         how many ended records the user has not seen; `readOnly` 'format-newer',
 *                                         'machine-other' or 'agent-unknown' for a task this host shows and leaves
 *                                         alone, else null;
 *                                         `next` the next three runs ({ slot, at }) of an active one; `folder` keeps
 *                                         those whose target is in that folder
 *   schedules.create { task }             { id } or { refused }
 *   schedules.update { id, revision, patch }   { revision }, { conflict: the current revision } or { refused }
 *   schedules.delete { id }               { deleted: true } or { refused }
 *   schedules.pause / resume { id }       { state } or { refused }
 *   schedules.keep { id }                 { state } or { refused }: the user's Keep of a task its conversation asked to
 *                                         delete, put back as resume puts it; one not paused so is left as it is
 *   schedules.runNow { id }               { runId } or { refused }: refused while the task waits for approval
 *   schedules.approve / reject { id, revision, command?, fingerprint? }   { state }, { conflict } or { refused }: a
 *                                         command task's approval names the hash of the command the window showed
 *                                         (`command`, model-command.js hashOf), a model's command's the fingerprint of
 *                                         the files it showed too (`fingerprint`, keyOf), which the host takes again
 *                                         now: files that differ give { conflict }, for the window to show them again;
 *                                         approved, their texts are kept (<id>.approved/). A reject stops the task's
 *                                         command under way
 *   schedules.commandView { id }           what an approval of a command task shows: { id, revision, origin, line, cwd,
 *                                         timeoutMinutes, wakeWhen, hash, again, argv, program, files, key, script,
 *                                         changes, error }, for a model's command its program and files as found now
 *                                         (their texts kept in <id>.proposed/), `changes` what differs from those the
 *                                         user last approved
 *   schedules.pauseAll {}                 { paused: n }
 *   schedules.resumeAll {}                { resumed: n }: resumes the tasks the last pauseAll paused that are still
 *                                         paused so (scheduler.js resumeAll); schedules.list's `pausedAll` counts them
 *   schedules.markSeen { id, runIds }     {}
 *   schedules.history { id, page?, anchor? }   page `page` (from 1) of the task's whole history, newest first, the
 *                                         page numbers standing on `anchor` runs (scheduler.js history, store.js
 *                                         history): { task, running, rows, total, anchor, newer, page, pages, size },
 *                                         or { refused } for a task that is not there
 *   schedules.stopRun { id }              { stopping: runId } or { refused }: asks the keeper of the task's command under
 *                                         way to stop (schedule-commands.js)
 *   schedules.stopCommands { reason }     { stopping: n, settled }: asks every command under way to stop, for `reason`
 *                                         ('user-stop', which a window sends before it stops the background
 *                                         conversations), and waits up to STOP_WAIT_MS for them to end
 *   schedules.retitle { id, title }       { title }: keeps `title` as the title of the conversation the task sends to,
 *                                         which a window found renamed; the task keeps its revision, or { refused }
 *   schedules.entry {}                    the system's entry that starts the host while no window is open, made to be
 *                                         as the tasks and the user's answer want it now (below): { state, reason,
 *                                         wanted, needed, consent }
 *   schedules.newChoices { engine }       what the form offers for a task that starts a new conversation of `engine`:
 *                                         { models: [{ id, name }], efforts: [{ value, name }], modes: [{ value, name,
 *                                         unasked }], defaultUnasked }: the models the host's engines list for it, and
 *                                         the efforts and modes a conversation of it the host has open offers (none
 *                                         when it has none open), `unasked` true for a mode in which a new
 *                                         conversation runs every tool without asking (src/schedules/permission.js
 *                                         startsUnasked), `defaultUnasked` true where the engine's own setting makes
 *                                         every new conversation of it run so
 *
 * schedules.list's answer carries `autostart`, that entry as it was last made here ({ state, reason, wanted, needed,
 * consent }, null before), and `blocked` while nothing runs for a reason other than the windows' switch.
 *
 * Every change of a task, its state or its records is told to the windows as the module event schedules.changed { id }
 * (moduleApi() emit), for them to read that task again.
 *
 * A task that starts a new conversation each time is made only in a folder the windows trust (trust.js trustOf:
 * trusted), and, where its mode makes its conversations run every tool without asking (or the engine's own setting does
 * for any mode), only with the user's confirmation of it in the task (permission.unasked true): a request without it is
 * refused, unasked-unconfirmed, for the window to ask the user and send it again. The conversations such a task started
 * that the core hands to be archived (scheduler.js onRetire: those past the latest 20 runs, every one once the user
 * deletes the task) go into <base>/schedules/archive/<id>.json and are archived as the session list's Archive does it,
 * through a window (the window action 'archive', host-supervisors.js the same), every ARCHIVE_MS and once handed: one
 * that still runs (a turn, a wait for the user, work in the background) waits for its end, one no open window lists
 * waits for one that does, and one archived already is done with. Nothing is archived while no window is open.
 *
 * One whose new conversations are temporary (target `temporary`) archives none: its conversations are the keeper's
 * (schedule-temps.js, `temps` of what the module returns), which registers each as temporary, counts it down from the
 * end of its turn by the minutes the windows wrote (enabled.json deleteAfterMinutes) and deletes it, with or without a
 * window, until a window makes it the user's. schedules.list gives each run of such a task what became of its
 * conversation (`temporary`: { state, deleteAt }, runState()), and schedules.history each run of the page, one older
 * than those the keeper has told from the session list's record (runStateOf()); removing the task, by the user's Delete (with nothing to
 * archive) or as a one-time task the core removes days after it ran (scheduler.js onRemoved), has the keeper delete
 * those counting down at once and one still in its turn once it ends.
 *
 * A task that runs a command (kind 'command') is made only in a folder the windows trust, as one that starts a new
 * conversation is, and its runs go to schedule-commands.js (opts.commands replaces it for the checks). The user's delete
 * of one whose command runs asks its keeper to stop (delete) and waits up to STOP_WAIT_MS before the task's files go. A
 * run of one that fails while it wakes nobody, after one that did not, or a third in a row that did not run, is told to
 * the user at once in one window (the window action 'notice', window-actions.js), the record marked as told; with no
 * window it waits for the summary of the next one that opens.
 *
 * One that wakes an existing conversation with its result keeps that conversation's permission mode as a prompt task
 * does, read now (the conversation opened in the host for it when it is not); where that mode runs every tool without
 * asking, it is made or moved to that conversation only with the user's confirmation (permission.unasked true): a request
 * without it is refused, unasked-unconfirmed, for the window to ask the user and send it again. Its wakes that wait for a
 * conversation's turn to end are tried again once that turn has ended and SETTLE_MS more have passed (the core's
 * onIdle), and every wake that waits when more windows are connected than before (wakeWindows). A wake given up, and the
 * first of a failure no longer sent because the same result woke the conversation three times in a row, are told to the
 * user at once in one window as a failure that wakes nobody is. One given up because its conversation is gone (the
 * core's target-gone, the task still running its command) is told instead to that conversation's lead supervisor, as
 * the supervisors' table names it (src/supervisors/leads.js leadNow), when it has one, as a notice of the supervisors
 * goes (src/supervisors/service.js tell, through deliver()); the window is told when there is none or it did not take it.
 *
 * A run is handed to dispatch(task, run, api), which opts.dispatch or setDispatch() replace. With opts.deliver (main.js
 * gives it) the dispatch is schedule-dispatch.js's, which sends the prompt to the conversation; without, the default
 * records the run as done (reason dispatch-stub) and touches no conversation, as the checks of the core want it.
 *
 * What a run needs to know of its conversation is kept when the task is made from a window: the permission mode the
 * conversation is in (module-api.js record() permission, src/schedules/permission.js), unless the window gave one, and
 * the real path of its folder with whether the windows trust it (trust.js trustOf), unless the window gave that. A task
 * paused because its conversation's mode grew wider takes the mode it is in now when the user resumes it, as the user's
 * new approval of it; one paused because its folder changed takes the folder's real path now. A target
 * conversation counts as gone when the session table (module-api.js sessions(), after a fresh listing) holds its
 * agent's whole list (wholeList()) and lists conversations of that agent and not it. Without that whole list (the
 * host's first listing not ended yet, as just after the host started, when the table has only the conversations the
 * host has open; the agent's listing failed, or answered without asking its program), with no conversation of that
 * agent listed, or with LIST_CUT_AT or more of them (a list that long may have been cut short, as Codex's is), that
 * cannot be told and the run goes on.
 *
 * The module returns { holdsHost(), onHoldsHost(fn), setDispatch(fn), targetGone(task), archive(), scheduler, requests, temps, dispose() }
 * (archive() looks at the conversations to archive now): holdsHost() is true while the keeper has a temporary
 * conversation to count down or delete, and
 * while the switch is on and a task of this machine is active, approved and set to run with VS Code closed, of an agent
 * whose conversations the host can continue with no window (src/engines/registry.js resumesWithoutWindow), unless the
 * user chose to run the tasks only while VS Code is open (enabled.json `autostart` false), or a run is waiting or under
 * way, for host.js not to end as idle then; fn(holding) hears each change of it. With that answer, and for a task set to
 * run only while VS Code is open, a run due while no window is open is skipped (schedule-dispatch.js, no-window).
 *
 * The entry (autostart.js reconcile) is made to be there while the core wants it (wantsEntry(): the switch on and a
 * task of this machine active, approved and set to run with VS Code closed, of such an agent) and the user allowed it (enabled.json
 * `autostart` true, which a window writes once the user answers), and not there otherwise: when the module starts,
 * after each request that changes a task, and when the core's wish changes (a task that expires). The Node this host
 * runs on goes with it as the spare one (autostart.js ownNode), noted for the launcher where no window noted one. Its
 * result goes to the host's log. opts.autostart ({ reconcile, backend?, ownNode? }, main.js gives autostart.js) turns
 * this on.
 *
 * With opts.uninstalled (main.js), a host no window has connected to in its life, as one the launcher started, runs
 * nothing once no editor keeps a copy of Agent Tower (launcher.js kept()): its uninstall hook did not run, and
 * holdsHost() is false then, so the host ends as idle.
 *
 * A model's delete of a task its conversation did not make pauses the task (scheduler.js stopFor), and the user is asked
 * whether to delete it or keep it, in one window: the window action 'scheduleAsk' (src/scheduled-tasks/window.js) goes
 * to the windows one at a time, and the first that shows the notification answers 'shown' at once, which the core
 * keeps in the task's state (asked()), so that no other window, nor a host started later, shows it again. While no
 * window can show it, it waits in that state: it is tried when the model asks, when more windows are connected than at
 * the last try, and every ASK_RETRY_MS while one is connected, looked at every ASK_MS. The user's Delete in the
 * notification is schedules.delete, and Keep schedules.keep.
 *
 * The models' requests: the scheduled-task tools of the conversations (schedule_* in Codex and OpenCode,
 * schedule-task.py in Claude Code) write theirs into <base>/schedules/requests/, which schedule-requests.js takes, the
 * calls behind them confirmed from the conversations' own events (checks.js createScheduleChecks()). What the host knows
 * of a conversation (conversationOf()): its folder and title from the host's record of it (moduleApi record(), else the
 * session table), its folder's trust from what the windows recorded (trust.js trustOf(): untrusted refuses, unknown is
 * kept as not trusted), and its permission mode from opts.permissionOf(key), by default the mode the host's record of it
 * gives, '' when the conversation is not open in the host (the first run then records it, as for a task a window made).
 * That of the conversation that asks fills the task's target and the user's fields, unless the request names another
 * target (targetFor()):
 *   - another conversation (`to`, its key as the messages list gives it, `<source id>:<session id>`, or with the engine
 *     id): one the session table lists, after a fresh listing, so that a conversation the model could not have seen is
 *     refused (target-unknown); not temporary and closed (target-gone, opts.closedTemporary as the run looks at it,
 *     schedule-dispatch.js), archived or not; its folder not marked untrusted. That conversation's folder, title, mode
 *     and trust fill the task.
 *   - a new conversation each time in a folder (`new_in`): only while the windows' switch for such tasks is on (new-off);
 *     of an agent the host starts conversations of (registry.js inHost and settingsDeclared), the asking conversation's
 *     unless `agent` names one, whose program is on this machine (agent-missing when moduleApi programHere() says it is
 *     not); in a folder that is there (folder) and that the windows trust (untrusted, as the user's form offers only
 *     those); with the agent's own model, effort and mode, as the form starts a task of the user's. Where those new
 *     conversations would run every tool without asking (the form's unasked-unconfirmed, or, for Claude Code and Codex,
 *     whose own defaults the form does not read, the mode opts.startsIn(engine, folder) says they start in), the task is made all
 *     the same, kept as such (permission.unasked, no mode recorded): its approval, which every task of a model's waits
 *     for, says so (src/scheduled-tasks/view.js unaskedWarning), and its runs then send as a run of the user's
 *     confirmed task does (schedule-dispatch.js newPermissionWhy), until a run records the mode it finds. Otherwise its
 *     permission mode is the asking conversation's where the agent is that conversation's, so that a new conversation
 *     that would run more unasked than the one that asked pauses the task at its run, else none, so that one that would
 *     run every tool unasked does.
 *
 * opts: base (dirs.js folder), dirs, shared (the shared folder of the supervisors' table, by default src/files.js
 * sharedHome()), info ({ build, version, installed } of this host, for the writer stamps), dispatch,
 * deliver (true, or schedule-dispatch.js's opts), autostart, uninstalled (true, or launcher.js kept()'s opts), log,
 * permissionOf(key) (by default the mode moduleApi record() gives), and for the checks now, timers, machine,
 * machineLabel, alive, limits, confirmMs, pollMs, requestPollMs, trustOf, archiveMs, tempPassMs (the keeper's passMs;
 * 0 for none), tempShared (the session list's folder the keeper writes in), askMs, askRetryMs, closedTemporary(engine,
 * sessionId) (whether a model's target conversation is temporary and closed), and startsIn(engine, folder) (the
 * permission mode a new conversation of `engine` starts in there, or a Promise of it, '' when it cannot be told;
 * main.js gives Claude Code's and Codex's).
 *
 * No editor API here.
 */
const path = require('path');
const { createStore } = require('../schedules/store');
const { createScheduler } = require('../schedules/scheduler');
const dirsOf = require('./dirs');
const { createScheduleChecks } = require('./checks');
const { createScheduleRequests } = require('./schedule-requests');

const LIST_CUT_AT = 100;
/* How long a delete, or the stop of every command, waits for the commands under way to end. */
const STOP_WAIT_MS = 20e3;
/* How often the conversations to archive are looked at. */
const ARCHIVE_MS = 60e3;
/* The states of a conversation that still runs. */
const STILL_RUNS = Object.freeze(['working', 'waiting', 'background']);
/* How often an ask of the user no window has shown is looked at, and how long it waits to be tried again while the
   same windows are connected. */
const ASK_MS = 2000;
const ASK_RETRY_MS = 60e3;

function create(opts = {}) {
  return (api) => {
    const say = (l) => { try { (opts.log || api.log)(l); } catch (_) { /* not logged */ } };
    const base = opts.base || dirsOf.home();
    const d = opts.dirs || dirsOf.dirs(base);
    const store = createStore({ base, info: opts.info, now: opts.now });
    const now = opts.now || Date.now;
    const holders = new Set();
    const trustOf = opts.trustOf || ((p) => require('./trust').trustOf(p, { base }));
    let scheduler = null;
    /* The temporary conversations of the tasks that start one. */
    const temps = require('./schedule-temps').createScheduleTemps({ api, store, now: opts.now, log: say,
      graceMs: () => store.enabled().deleteAfterMinutes * 60e3, ...(opts.tempPassMs !== undefined ? { passMs: opts.tempPassMs } : {}),
      ...(opts.tempShared ? { shared: opts.tempShared } : {}),
      emit: (id) => { if (typeof api.emit === 'function') api.emit('schedules.changed', { id }); } });
    /* Whether the host is held, by a task or by a temporary conversation to delete, told to each listener. */
    const holdsNow = () => { try { return scheduler.holdsHost() || temps.holds(); } catch (_) { return temps.holds(); } };
    const tellHold = () => { const h = holdsNow(); for (const fn of [...holders]) { try { fn(h); } catch (_) { /* the others still hear it */ } } };
    const tempHold = temps.onHolds(() => { if (scheduler) tellHold(); });

    /* A host no window has reached in its life, once no editor keeps a copy of Agent Tower. */
    let windowSeen = false;
    const keptOpts = opts.uninstalled && typeof opts.uninstalled === 'object' ? opts.uninstalled : {};
    function blocked() {
      if (!opts.uninstalled) return '';
      try { if (api.windows() > 0) windowSeen = true; } catch (_) { /* as before */ }
      if (windowSeen) return '';
      let kept = true;
      const onUnsure = (w) => { if (w !== unsureSaid) { unsureSaid = w; say(`scheduled tasks: ${w}: Agent Tower's copy counts as installed`); } };
      try { kept = require('./launcher').kept(d, { onUnsure, ...keptOpts }); } catch (_) { kept = true; }
      const why = kept ? '' : 'uninstalled: no editor keeps a copy of Agent Tower, and no window has reached this host';
      if (why !== blockedSaid) { blockedSaid = why; say(why ? `scheduled tasks: nothing runs: ${why}` : 'scheduled tasks: a copy of Agent Tower is installed again; the tasks run'); }
      return why;
    }
    let blockedSaid = '';
    /* The last list of a profile that could not be read, said once while it lasts. */
    let unsureSaid = '';

    async function targetGone(task) {
      const t = task.target || {};
      if (t.kind !== 'conversation') return null;
      try { if (typeof api.relist === 'function') await api.relist(); } catch (_) { /* the rows listed before */ }
      /* A table without its agent's whole list, as the host has before its first listing ends, lists only some. */
      try { if (typeof api.wholeList === 'function' && api.wholeList(t.engine) !== true) return null; } catch (_) { return null; }
      let rows = [];
      try { rows = api.sessions() || []; } catch (_) { return null; }
      const mine = rows.filter((r) => r && r.engine === t.engine);
      if (!mine.length || mine.length >= LIST_CUT_AT) return null;
      return !mine.some((r) => r.sessionId === t.sessionId || (typeof api.hostKeyOf === 'function' && api.hostKeyOf(r.sourceId, r.sessionId) === t.key));
    }

    const delivery = !opts.dispatch && opts.deliver ? require('./schedule-dispatch').create(Object.assign({ api, base, log: say, trustOf, temps,
      onlyWhileOpen: () => store.enabled().autostart === false,
      onRecorded: (task, mode) => { if (scheduler.notePermission(task.id, task.revision, mode)) say(`scheduled tasks: task ${task.id} keeps the permission mode its first run found, ${mode}`); } },
    typeof opts.deliver === 'object' ? opts.deliver : {})) : null;

    /* The commands of the tasks that run one. */
    const commands = opts.commands || require('./schedule-commands').createCommands(Object.assign({ store, d, api, log: say }, opts.commandOpts || {}));
    scheduler = createScheduler({
      store,
      now: opts.now,
      timers: opts.timers,
      dispatch: opts.dispatch || delivery || undefined,
      commands,
      onRun: (task, doc) => { noticeFor(task, doc).catch((e) => say(`scheduled tasks: telling a window of task ${task.id}: ${(e && e.message) || e}`)); },
      blocked,
      onWant: () => { entrySoon(); },
      /* A task whose new conversations are temporary has them deleted when it goes, by the user's Delete or on its own
         as a one-time task days after it ran. */
      onRemoved: (task) => { if (task && task.target && task.target.temporary === true) temps.taskDeleted(task.id); },
      onAsk: () => { askSoon(); },
      onIdle: (key, fn) => whenIdle(key, fn),
      onRetire: (task, keys) => {
        try { store.addArchive(task.id, keys); } catch (e) { say(`scheduled tasks: keeping the conversations of task ${task.id} to archive: ${(e && e.message) || e}`); return; }
        say(`scheduled tasks: ${keys.length} conversation${keys.length === 1 ? '' : 's'} of task ${task.id} to archive`);
        archiveSoon();
      },
      context: api,
      targetGone: opts.targetGone || targetGone,
      machine: opts.machine,
      machineLabel: opts.machineLabel,
      alive: opts.alive,
      limits: opts.limits,
      log: say,
      emit: (id) => { if (typeof api.emit === 'function') api.emit('schedules.changed', { id }); },
      onHold: () => { tellHold(); },
    });

    /* ---------- telling the user of a command that wakes nobody ---------- */
    const FAILED = Object.freeze(['failed', 'timeout', 'unknown']);
    const failedRun = (r) => !!r && FAILED.includes(r.outcome) && String(r.reason || '').split(':')[0].trim() !== 'stopped';
    const notRun = (r) => !!r && r.outcome === 'skipped' && ['queue-timeout', 'command-busy'].includes(String(r.reason || '').split(':')[0].trim());
    /* A run `doc` of command task `task` that wakes nobody, told once in one window: a failure after a run that did not
       fail, or the third run in a row that did not run. */
    async function noticeFor(task, doc) {
      if (!task || task.kind !== 'command' || !doc || doc.told === true || !task.target) return;
      const recs = store.runs(task.id).map((x) => x.doc).filter((r) => r.outcome !== 'dispatched');
      const i = recs.findIndex((r) => r.runId === doc.runId && r.slot === doc.slot);
      const before = i > 0 ? recs.slice(0, i) : [];
      let text = '';
      const label = `${Number(task.number) > 0 ? `#${task.number} ` : ''}"${String(task.name || '').slice(0, 100)}"`;
      const word = String(doc.reason || '').split(':')[0].trim();
      const detail = String(doc.reason || '').split(':').slice(1).join(':').trim();
      /* A result given up because the conversation it wakes is gone. */
      let gone = false;
      /* One that wakes a conversation, or a new one each time: a result given up, or the first failure no longer sent for
         being the same. */
      if (task.target.kind === 'conversation' || task.target.kind === 'new') {
        const w = doc.wake && typeof doc.wake === 'object' ? doc.wake : null;
        const prev = before.filter((r) => r.wake && typeof r.wake === 'object' && r.wake.state !== 'none').pop();
        const was = prev ? prev.wake.state : '';
        const title = task.target.kind === 'new' ? `a new ${task.target.temporary === true ? 'temporary ' : ''}conversation` : `"${String(task.target.title || 'its conversation').slice(0, 100)}"`;
        const why = w ? String(w.reason || '').split(':').slice(1).join(':').trim() : '';
        gone = !!w && task.target.kind === 'conversation' && String(w.reason || '').split(':')[0].trim() === 'target-gone';
        if (w && w.state === 'given-up' && was !== 'given-up') {
          text = `The result of scheduled task ${label} did not reach ${title}: ${why || 'it could not be delivered'}.${gone ? ' The task keeps running; edit it to wake another conversation.' : ''}`;
        }
        else if (w && w.state === 'suppressed' && was !== 'suppressed') text = `Scheduled task ${label} failed again with the same result, so it no longer wakes ${title} until the result changes.`;
      }
      else if (failedRun(doc) && !failedRun(before[before.length - 1])) {
        text = `Scheduled task ${label} ${doc.outcome === 'timeout' ? 'timed out' : doc.outcome === 'unknown' ? 'ended in a way Agent Tower does not know' : 'failed'}: ${word === 'exit' ? `exit ${detail}` : detail || doc.outcome}.`;
      }
      else if (notRun(doc)) {
        const count = (r) => (notRun(r) ? Math.max(1, Number(r.command && r.command.count) || 1) : 0);
        let n = 0;
        for (let k = before.length; k >= 0; k--) { const r = k === before.length ? doc : before[k]; const c = count(r); if (!c) break; n += c; }
        const was = n - count(doc);
        if (n >= 3 && was < 3) text = `Scheduled task ${label} has not run ${n} times in a row: ${String(doc.reason || '').split(':').slice(1).join(':').trim()}.`;
      }
      if (!text) return;
      if (gone && await toLead(task, text)) { scheduler.markTold({ id: task.id, runIds: [doc.runId] }); return; }
      if (!(Number(safe(() => api.windows())) > 0) || typeof api.windowAction !== 'function') return;
      const got = await api.windowAction('notice', { taskId: task.id, runId: doc.runId, slot: doc.slot, text, log: (doc.command && !doc.command.logGone && doc.command.log) || '' }, {});
      if (got && (got.outcome === 'shown' || got.shown === true)) scheduler.markTold({ id: task.id, runIds: [doc.runId] });
    }
    /* Tells `text` of command task `task` to the lead supervisor of the conversation it wakes, as the supervisors' notices
       go; whether that supervisor took it. */
    async function toLead(task, text) {
      if (typeof api.deliver !== 'function' || typeof api.sessionKeyOf !== 'function' || typeof api.hostKeyOf !== 'function') return false;
      const table = require('../supervisors/table');
      let to = '';
      try {
        const k = api.sessionKeyOf(task.target.key);
        const st = table.state(path.join(opts.shared || require('../files').sharedHome(), 'supervisors'));
        const lead = k ? require('../supervisors/leads').leadNow(st.table, st.leads, k, table.stewardsOf(st.table, k)) : '';
        const p = lead ? require('../supervisors/keys').parse(lead) : null;
        to = p ? api.hostKeyOf(p.sourceId, p.sessionId) : '';
      } catch (_) { to = ''; }
      if (!to) return false;
      let d = null;
      try { d = await api.deliver(to, require('../../chat/src/notices').withEnd(`${table.NOTICE_HEAD}, not a message from the user: ${text}`)); } catch (_) { d = null; }
      if (d && d.outcome === 'submitted') { say(`scheduled tasks: the lead supervisor ${to} of task ${task.id}'s conversation was told that it is gone`); return true; }
      return false;
    }

    /* ---------- the system's entry ---------- */
    let entry = null;
    let entrying = null;
    let entryAgain = false;
    function entryNow() {
      if (!opts.autostart || typeof opts.autostart.reconcile !== 'function') return Promise.resolve(entry);
      if (entrying) { entryAgain = true; return entrying; }
      entrying = (async () => {
        do {
          entryAgain = false;
          const needed = scheduler.wantsEntry();
          const consent = store.enabled().autostart;
          const wanted = needed && consent === true;
          let r;
          /* The Node this host runs on, for a launcher no window noted one for (autostart.js ownNode). */
          let spareNode = null;
          try { spareNode = (typeof opts.autostart.ownNode === 'function' ? opts.autostart.ownNode : require('./autostart').ownNode)(); } catch (_) { spareNode = null; }
          try { r = await opts.autostart.reconcile({ wanted, d, log: say, spareNode, ...(opts.autostart.backend ? { backend: opts.autostart.backend } : {}) }); } catch (e) { r = { state: 'failed', reason: `crontab-failed: ${(e && e.message) || e}` }; }
          const next = { state: r.state, reason: r.reason || null, wanted, needed, consent, at: now() };
          const changed = !entry || entry.state !== next.state || entry.reason !== next.reason || entry.wanted !== next.wanted || entry.needed !== next.needed || entry.consent !== next.consent;
          entry = next;
          if (changed) {
            say(`scheduled tasks: the entry that starts the host while VS Code is closed is ${r.state}${r.reason ? ` (${r.reason})` : ''}: ${needed ? (consent === true ? 'a task wants it' : consent === false ? 'the user chose to run tasks only while VS Code is open' : 'the user has not been asked yet') : 'no task wants it'}`);
            if (typeof api.emit === 'function') api.emit('schedules.changed', { id: '' });
          }
        } while (entryAgain);
        return entry;
      })().finally(() => { entrying = null; });
      return entrying;
    }
    function entrySoon() { entryNow().catch((e) => say(`scheduled tasks: the entry: ${(e && e.message) || e}`)); }
    const entryOut = () => (entry ? { state: entry.state, reason: entry.reason, wanted: entry.wanted, needed: entry.needed, consent: entry.consent } : null);

    /* ---------- what a task made from a window keeps ---------- */
    const safe = (fn) => { try { return fn(); } catch (_) { return null; } };
    const trustNow = (cwd) => { const tr = cwd ? safe(() => trustOf(cwd)) : null; return tr && tr.of ? { trusted: tr.state === 'trusted', realPath: tr.of, at: now() } : null; };
    const permissionModes = require('../schedules/permission');
    /* Whether a new conversation of `target` runs every tool without asking. */
    const unaskedOf = (t) => permissionModes.startsUnasked(String(t.engine || ''), String((t.settings && t.settings.permissionMode) || ''),
      { runsUnasked: () => (typeof api.runsUnasked === 'function' ? api.runsUnasked(String(t.engine || '')) : null) });
    /* Why a task that starts new conversations of `t`, with `permission`, is not made or changed so, or ''. */
    function newFault(t, permission) {
      const cwd = String(t.cwd || '');
      const tr = cwd && path.isAbsolute(cwd) ? safe(() => trustOf(cwd)) : null;
      if (!tr || tr.state !== 'trusted') return `untrusted: VS Code has not trusted ${cwd || 'its folder'} in a window of this machine, so no task starts a conversation there`;
      if (unaskedOf(t) && !(permission && permission.unasked === true)) {
        return 'unasked-unconfirmed: its new conversations would run every tool without asking, which the user has to confirm for the task';
      }
      return '';
    }
    /* The permission a command task that wakes new conversations keeps: none recorded yet, and whether the user confirmed
       that they run every tool unasked. */
    const freshPermission = (given) => Object.assign({ recorded: '' }, given && given.unasked === true ? { unasked: true } : {});
    /* Whether two targets of a new conversation start the same one: agent, folder, settings and being temporary. */
    const sameNew = (x, y) => JSON.stringify([x.engine, x.cwd, x.settings || null, x.temporary === true]) === JSON.stringify([y.engine, y.cwd, y.settings || null, y.temporary === true]);
    /* Why a command task in folder `cwd` is not made or changed so, or '': its folder is not trusted. */
    function commandFault(cwd) {
      const tr = cwd && path.isAbsolute(cwd) ? safe(() => trustOf(cwd)) : null;
      return !tr || tr.state !== 'trusted' ? `untrusted: VS Code has not trusted ${cwd || 'its folder'} in a window of this machine, so no command runs there` : '';
    }
    /* The permission a command task that wakes conversation `t` keeps: `given`, else the mode the conversation is in now;
       refused where that mode runs every tool without asking and the user has not confirmed it. */
    async function wakePermission(t, given) {
      const recorded = given && typeof given.recorded === 'string' && given.recorded ? given.recorded : await modeNow(t);
      const unasked = !!(given && given.unasked === true);
      if (recorded && permissionModes.wider(String(t.engine || ''), recorded, '') && !unasked) {
        return { refused: 'unasked-unconfirmed: its conversation runs every tool without asking, which the user has to confirm for a command\'s output to wake it' };
      }
      return { permission: Object.assign({ recorded }, unasked ? { unasked: true } : {}) };
    }
    async function filled(a) {
      const src = a && a.task && typeof a.task === 'object' ? a.task : null;
      if (src && src.kind === 'command') {
        const cwd = String((src.command && src.command.cwd) || '');
        const why = commandFault(cwd);
        if (why) return { refused: why };
        const task = Object.assign({}, src, { trust: trustNow(cwd) });
        const t = src.target && src.target.kind === 'conversation' ? src.target : null;
        if (t) {
          const p = await wakePermission(t, src.permission);
          if (p.refused) return p;
          task.permission = p.permission;
        }
        /* One that wakes a new conversation each time is held to what a new one is, as a task that starts one is; the
           task's folder stays its command's. */
        if (src.target && src.target.kind === 'new') {
          const nw = newFault(src.target, src.permission);
          if (nw) return { refused: nw };
          task.permission = freshPermission(src.permission);
        }
        return Object.assign({}, a, { task });
      }
      if (src && src.target && src.target.kind === 'new') {
        const why = newFault(src.target, src.permission);
        if (why) return { refused: why };
        return src.trust ? a : Object.assign({}, a, { task: Object.assign({}, src, { trust: trustNow(String(src.target.cwd || '')) }) });
      }
      const t = src && src.target && src.target.kind === 'conversation' ? src.target : null;
      if (!t) return a;
      const task = Object.assign({}, src);
      if (!(task.permission && typeof task.permission.recorded === 'string' && task.permission.recorded)) {
        const rec = safe(() => api.record(String(t.key || '')));
        if (rec && rec.permission && rec.permission.mode) task.permission = { recorded: rec.permission.mode };
      }
      if (!task.trust) { const tr = trustNow(String(t.cwd || '')); if (tr) task.trust = tr; }
      return Object.assign({}, a, { task });
    }
    /* The mode the conversation is in now, opened in the host for it when it is not; '' when it cannot be read. */
    async function modeNow(t) {
      let rec = safe(() => api.record(String(t.key || '')));
      if (!rec) { try { await api.open(String(t.sessionId || ''), { engine: String(t.engine || '') }); } catch (_) { /* not readable now */ } rec = safe(() => api.record(String(t.key || ''))); }
      return (rec && rec.permission && rec.permission.mode) || '';
    }
    /* A change that makes a task start new conversations, or changes how, is held to what a new one is. */
    async function changed(a) {
      const id = String((a && a.id) || '');
      const before = store.task(id);
      const patch = a && a.patch && typeof a.patch === 'object' ? a.patch : {};
      if (before && before.kind === 'command') {
        const next = Object.assign({}, patch);
        /* A command moved to another folder is held to that folder's trust, and keeps its real path. */
        if (patch.command && patch.command.cwd && patch.command.cwd !== (before.command && before.command.cwd)) {
          const why = commandFault(String(patch.command.cwd));
          if (why) return { refused: why };
          next.trust = trustNow(String(patch.command.cwd));
        }
        /* One that comes to wake another conversation, or is confirmed for its mode, keeps that conversation's mode. */
        const t = patch.target && patch.target.kind === 'conversation' ? patch.target : null;
        const was = before.target && before.target.kind === 'conversation' ? before.target : null;
        if ((t && !(was && was.key === t.key)) || (!('target' in patch) && was && 'permission' in patch)) {
          const p = await wakePermission(t || was, patch.permission);
          if (p.refused) return p;
          next.permission = p.permission;
        }
        /* One that comes to wake new conversations, or new ones of other settings, is held to what a new one is, and takes
           the mode the next one finds. */
        const nt = 'target' in patch ? patch.target : before.target;
        const wasNew = before.target && before.target.kind === 'new' ? before.target : null;
        if (nt && nt.kind === 'new' && ('target' in patch || 'permission' in patch)) {
          const nw = newFault(nt, 'permission' in patch ? patch.permission : before.permission);
          if (nw) return { refused: nw };
          if ('target' in patch && !(wasNew && sameNew(wasNew, nt))) next.permission = freshPermission(patch.permission);
        }
        return Object.assign({}, a, { patch: next });
      }
      const t = 'target' in patch ? patch.target : before && before.target;
      if (!t || t.kind !== 'new' || !before || (!('target' in patch) && !('permission' in patch))) return a;
      const why = newFault(t, 'permission' in patch ? patch.permission : before.permission);
      if (why) return { refused: why };
      return 'target' in patch && !('trust' in patch) ? Object.assign({}, a, { patch: Object.assign({}, patch, { trust: trustNow(String(t.cwd || '')) }) }) : a;
    }
    async function resumed(a) {
      const id = String((a && a.id) || '');
      const task = store.task(id);
      const s = store.state(id);
      /* A task that starts new conversations, paused because one ran with more unasked than its runs found before,
         takes the mode its next one finds once the user resumes it. */
      if (task && task.target && task.target.kind === 'new' && s && s.status === 'paused' && s.pausedReason === 'permission-widened' && task.permission && task.permission.recorded) {
        scheduler.update({ id, revision: task.revision, patch: { permission: Object.assign({}, task.permission, { recorded: '' }) } }, user);
      }
      /* A command whose folder changed takes the folder's real path now. */
      if (task && task.kind === 'command' && s && s.status === 'paused' && s.pausedReason && String(s.pausedReason).startsWith('folder-changed')) {
        const tr = trustNow(String((task.command && task.command.cwd) || ''));
        if (tr) scheduler.update({ id, revision: task.revision, patch: { trust: tr } }, user);
      }
      const t = task && task.target && task.target.kind === 'conversation' ? task.target : null;
      if (t && s && s.status === 'paused') {
        if (s.pausedReason === 'permission-widened') {
          const mode = await modeNow(t);
          const r = scheduler.update({ id, revision: task.revision, patch: { permission: { recorded: mode } } }, user);
          if (r && r.revision) say(`scheduled tasks: task ${id} resumed by the user with its conversation in ${mode || 'a mode that cannot be read now'}`);
        } else if (s.pausedReason === 'folder-changed' && task.kind !== 'command') {
          const tr = trustNow(String(t.cwd || ''));
          if (tr) scheduler.update({ id, revision: task.revision, patch: { trust: tr } }, user);
        }
      }
      return scheduler.resume(a || {});
    }

    const user = { kind: 'user' };
    /* A request that may change what the entry should be: the entry is made again after it. */
    const changing = (fn) => async (a, who) => { const r = await fn(a, who); entrySoon(); return r; };
    /* Each run of a task whose new conversations are temporary, with what became of its conversation. */
    const withTemps = (r) => {
      for (const x of (r && Array.isArray(r.tasks) ? r.tasks : [])) {
        if (!x || !x.task || !x.task.target || x.task.target.temporary !== true || !Array.isArray(x.lastRuns)) continue;
        x.lastRuns = x.lastRuns.map((run) => { const st = run && temps.runState(x.task.id, run.runId); return st ? Object.assign({}, run, { temporary: st }) : run; });
      }
      return r;
    };
    /* The same for a page of a task's whole history, whose older runs the keeper tells from the session list's record. */
    const historyWithTemps = (r) => {
      if (!r || !r.task || !r.task.target || r.task.target.temporary !== true || !Array.isArray(r.rows)) return r;
      return Object.assign({}, r, { rows: r.rows.map((run) => { const st = run && temps.runStateOf(r.task, run); return st ? Object.assign({}, run, { temporary: st }) : run; }) });
    };
    /* The user's delete: a task whose conversations are temporary archives none of them; the core's onRemoved has them
       deleted. */
    /* ---------- a command task's approval ---------- */
    const modelCommand = require('../schedules/model-command');
    /* What an approval of command task `id` shows (schedules.commandView above). */
    async function commandView(a) {
      const id = String((a && a.id) || '');
      const task = /^[0-9a-f]{12}$/.test(id) ? store.task(id) : null;
      if (!task || task.kind !== 'command' || !task.command) return { refused: 'there is no such task that runs a command' };
      const c = task.command;
      const view = { id, revision: task.revision, origin: c.origin === 'model' ? 'model' : 'user', line: String(c.line || ''), cwd: String(c.cwd || ''),
        timeoutMinutes: Number(c.timeoutMinutes) || 0, wakeWhen: String((task.wake && task.wake.when) || ''), hash: modelCommand.hashOf(c), again: !!(task.approval && task.approval.again === true) };
      if (view.origin !== 'model') return view;
      const p = await commands.proposalOf(c);
      if (p.refused) return Object.assign(view, { error: p.refused });
      try { modelCommand.saveCopies(store.paths.proposedOf(id), p); } catch (e) { say(`scheduled tasks: keeping the files of task ${id} to show: ${(e && e.message) || e}`); }
      const was = view.again ? modelCommand.readCopies(store.paths.approvedOf(id)) : null;
      const changes = was ? [modelCommand.changeOf(was.fingerprint, p.fingerprint), ...Object.keys(p.texts).filter((r) => was.texts[r] !== undefined && was.texts[r] !== p.texts[r])
        .map((r) => ({ real: r, lines: modelCommand.diffOf(was.texts[r], p.texts[r]) }))].filter(Boolean) : [];
      return Object.assign(view, {
        argv: [p.program.interpreter, ...p.program.interpArgs, p.program.script, ...p.args], program: p.program,
        files: p.fingerprint.map((f) => ({ real: f.real, size: f.size, mtime: f.mtime, sha: f.sha256 ? f.sha256.slice(0, 12) : '', exempt: f.exempt === true })),
        key: modelCommand.keyOf(p.fingerprint), script: String(p.texts[p.program.script] || ''), changes,
      });
    }
    /* The user's approval: a model's command with the files the host finds now, when they are those the window showed. */
    async function approved(a) {
      const id = String((a && a.id) || '');
      const task = /^[0-9a-f]{12}$/.test(id) ? store.task(id) : null;
      if (!task || task.kind !== 'command' || !task.command || task.command.origin !== 'model' || !a || a.revision !== task.revision) return scheduler.approve(a || {});
      if (typeof a.fingerprint !== 'string' || !a.fingerprint) return { refused: 'window-old: the files of a model\'s command were not shown; update Agent Tower in this window to approve it' };
      const p = await commands.proposalOf(task.command);
      if (p.refused) return { refused: p.refused };
      if (a.fingerprint !== modelCommand.keyOf(p.fingerprint)) return { conflict: task.revision };
      const r = scheduler.approve(Object.assign({}, a, { found: { program: p.program, fingerprint: p.fingerprint } }));
      if (r && r.state) { try { modelCommand.saveCopies(store.paths.approvedOf(id), p); } catch (e) { say(`scheduled tasks: keeping the approved files of task ${id}: ${(e && e.message) || e}`); } }
      return r;
    }
    /* The user's reject, which stops the task's command under way. */
    const rejected = (a) => {
      const r = scheduler.reject(a || {});
      const id = String((a && a.id) || '');
      if (r && r.state && scheduler.commandRuns().includes(id)) commands.stop(id, 'reject');
      return r;
    };
    /* A model's command: `given` its parameters' { line, cwd, timeoutMinutes }, `before` the command it changes; in this
       conversation's folder or one in it, which VS Code trusts, of the one shape, its script there with what runs it. */
    async function commandFor(given, caller, conv, before) {
      const g = given && typeof given === 'object' ? given : {};
      const b = before && typeof before === 'object' ? before : {};
      const line = typeof g.line === 'string' ? g.line : String(b.line || '');
      const home = String((conv && conv.cwd) || '');
      const cwd = path.resolve(String(g.cwd || b.cwd || home || ''));
      if (!home) return { refused: 'cwd: Agent Tower does not know this conversation\'s folder, which a model\'s command runs in' };
      const inside = (x, f) => { const rel = path.relative(f, x); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
      const real = (x) => { try { return require('fs').realpathSync.native(x); } catch (_) { return ''; } };
      if (!real(cwd) || !inside(real(cwd), real(home) || home)) return { refused: `cwd: a model's command runs in this conversation's folder, ${home}, or a folder in it` };
      const why = commandFault(cwd);
      if (why) return { refused: why };
      const command = { line, cwd, timeoutMinutes: Number.isInteger(g.timeoutMinutes) ? g.timeoutMinutes : Number(b.timeoutMinutes) || 30 };
      const p = await commands.proposalOf(command);
      if (p.refused) return { refused: p.refused };
      return { command, trust: trustNow(cwd) };
    }
    /* A model's delete: of a task it made whose command runs, the command is stopped first. */
    const removedFor = async (a, by) => {
      const id = String((a && a.id) || '');
      const task = /^[0-9a-f]{12}$/.test(id) ? store.task(id) : null;
      const mine = !!task && !!task.createdBy && task.createdBy.kind === 'model' && task.createdBy.key === by.key;
      if (mine && scheduler.commandRuns().includes(id)) {
        commands.stop(id, 'delete');
        await scheduler.settled([id], STOP_WAIT_MS);
      }
      return scheduler.remove(a || {}, by);
    };
    const removed = async (a) => {
      const id = String((a && a.id) || '');
      /* A command under way is stopped first; one that has not ended after STOP_WAIT_MS keeps its claim folder. */
      if (scheduler.commandRuns().includes(id)) {
        commands.stop(id, 'delete');
        await scheduler.settled([id], STOP_WAIT_MS);
      }
      const before = store.task(id);
      const temporary = !!before && !!before.target && before.target.temporary === true;
      return temporary ? scheduler.remove(a || {}, user, { archive: false, why: 'removed; its temporary conversations are deleted' }) : scheduler.remove(a || {});
    };
    const subs = [
      api.handle('schedules.list', (a) => Object.assign(withTemps(scheduler.list(a || {})), { autostart: entryOut() })),
      api.handle('schedules.create', changing(async (a) => { const f = await filled(a || {}); return f && f.refused ? f : scheduler.create(f, user); })),
      api.handle('schedules.update', changing(async (a) => { const f = await changed(a || {}); return f && f.refused ? f : scheduler.update(f, user); })),
      api.handle('schedules.delete', changing((a) => removed(a))),
      api.handle('schedules.pause', changing((a) => scheduler.pause(a || {}))),
      api.handle('schedules.resume', changing((a) => resumed(a || {}))),
      api.handle('schedules.keep', changing((a) => scheduler.keep(a || {}))),
      api.handle('schedules.runNow', (a) => scheduler.runNow(a || {})),
      api.handle('schedules.approve', changing((a) => approved(a || {}))),
      api.handle('schedules.reject', changing((a) => rejected(a || {}))),
      api.handle('schedules.commandView', (a) => commandView(a || {})),
      api.handle('schedules.pauseAll', changing(() => scheduler.pauseAll())),
      api.handle('schedules.resumeAll', changing(() => scheduler.resumeAll())),
      api.handle('schedules.markSeen', (a) => scheduler.markSeen(a || {})),
      api.handle('schedules.history', (a) => historyWithTemps(scheduler.history(a || {}))),
      api.handle('schedules.retitle', (a) => scheduler.retitle(a || {})),
      api.handle('schedules.stopRun', (a) => scheduler.stopRun(a || {})),
      api.handle('schedules.stopCommands', async (a) => {
        const ids = scheduler.commandRuns();
        const r = scheduler.stopCommands({ reason: String((a && a.reason) || 'user-stop') });
        const settled = ids.length ? await scheduler.settled(ids, STOP_WAIT_MS) : true;
        return { stopping: r.stopping || 0, settled };
      }),
      api.handle('schedules.newChoices', (a) => newChoices(String((a && a.engine) || ''))),
      api.handle('schedules.entry', async () => {
        await scheduler.tick();
        await entryNow();
        return entryOut() || { state: 'absent', reason: 'off: this host makes no entry', wanted: false, needed: false, consent: null };
      }),
    ];
    /* What the form offers for a task that starts a new conversation of `engine`. */
    async function newChoices(engine) {
      const registry = require('../engines/registry');
      if (!registry.isEngine(engine)) return { refused: `agent-unknown: ${JSON.stringify(engine.slice(0, 40))} is no agent this version of Agent Tower knows` };
      const models = typeof api.models === 'function' ? await api.models(engine) : [];
      let options = [];
      try {
        const row = (api.sessions() || []).find((r) => r && r.open && r.engine === engine);
        options = row && typeof api.options === 'function' ? api.options(api.hostKeyOf(row.sourceId, row.sessionId)) : [];
      } catch (_) { options = []; }
      const valuesOf = (id) => ((options.find((o) => o.id === id) || {}).values || []).filter((v) => !v.disabledBy).map((v) => ({ value: v.value, name: v.name }));
      const target = (mode) => ({ engine, settings: { permissionMode: mode } });
      return { models, efforts: valuesOf('effort'), modes: valuesOf('mode').map((v) => Object.assign(v, { unasked: unaskedOf(target(v.value)) })), defaultUnasked: unaskedOf(target('')) };
    }

    /* ---------- the conversations to archive ---------- */
    let archiving = null, archiveAgain = false;
    const sessionStore = require('../session-store');
    const archivedNow = () => { try { return sessionStore.archivedIn(path.join(require('../files').sharedHome(), sessionStore.STORE_DIR)); } catch (_) { return new Set(); } };
    async function archiveDue() {
      const due = store.archiveDue();
      if (!due.length) return;
      if (!(Number(safe(() => api.windows())) > 0)) return;
      const marked = archivedNow();
      for (const { id, keys } of due) {
        const left = [];
        const asked = new Map();
        for (const key of keys) {
          const i = key.indexOf(':');
          const engine = i > 0 ? key.slice(0, i) : '', sid = i > 0 ? key.slice(i + 1) : '';
          const sourceId = engine ? api.sourceIdOf(engine) : '';
          if (!sourceId || !sid) continue;
          if (marked.has(sessionStore.storeKey(sourceId, sid))) continue;
          const rec = safe(() => api.record(key));
          if (rec && STILL_RUNS.includes(rec.state)) { left.push(key); continue; }
          (asked.get(sourceId) || asked.set(sourceId, []).get(sourceId)).push({ key, sid });
        }
        for (const [sourceId, list] of asked) {
          let got = null;
          try { got = await api.windowAction('archive', { sourceId, sessionIds: list.map((x) => x.sid) }, {}); } catch (_) { got = null; }
          const rows = Array.isArray(got) ? got : got && Array.isArray(got.results) ? got.results : [];
          const done = new Set(rows.filter((r) => r && r.outcome === 'archived').map((r) => r.sessionId));
          for (const x of list) if (!done.has(x.sid)) left.push(x.key);
          if (done.size) say(`scheduled tasks: archived ${done.size} conversation${done.size === 1 ? '' : 's'} task ${id} started`);
        }
        if (left.length !== keys.length) { try { store.putArchive(id, left); } catch (e) { say(`scheduled tasks: the conversations of task ${id} to archive: ${(e && e.message) || e}`); } }
      }
    }
    function archiveSoon() {
      if (archiving) { archiveAgain = true; return archiving; }
      archiving = (async () => {
        do { archiveAgain = false; await archiveDue(); } while (archiveAgain);
      })().catch((e) => say(`scheduled tasks: archiving: ${(e && e.message) || e}`)).finally(() => { archiving = null; });
      return archiving;
    }
    const archiveTimer = setInterval(() => { archiveSoon(); }, Number(opts.archiveMs) > 0 ? Number(opts.archiveMs) : ARCHIVE_MS);
    if (typeof archiveTimer.unref === 'function') archiveTimer.unref();

    /* ---------- the user's answer a model's delete waits for ---------- */
    let asking = null, askAgain = false;
    /* Whether an ask may wait for a window (true at first, for those an earlier host left), and the last try: when, and
       with how many windows connected. */
    let askPending = true, askTried = { at: 0, windows: 0 };
    const askRetryMs = Number(opts.askRetryMs) > 0 ? Number(opts.askRetryMs) : ASK_RETRY_MS;
    async function askDue() {
      const due = scheduler.asks();
      askPending = due.length > 0;
      const windows = Number(safe(() => api.windows())) || 0;
      if (!due.length || !(windows > 0) || typeof api.windowAction !== 'function') return;
      askTried = { at: now(), windows };
      for (const a of due) {
        const t = a.target && typeof a.target === 'object' ? a.target : {};
        const title = String((conversationOf(a.key) || {}).title || (t.key === a.key ? t.title || '' : '')).slice(0, 200);
        let got = null;
        try { got = await api.windowAction('scheduleAsk', { id: a.id, number: a.number, name: a.name, key: a.key, title, from: a.from, target: t }, {}); } catch (_) { got = null; }
        if (got && got.outcome === 'shown') {
          if (scheduler.asked(a.id, a.at)) say(`scheduled tasks: a window asks the user whether to delete task ${a.id}, which ${a.key} asked to delete`);
        } else say(`scheduled tasks: no window could ask the user about task ${a.id} yet${got && got.reason ? ` (${got.reason})` : ''}`);
      }
      askPending = scheduler.asks().length > 0;
    }
    function askSoon() {
      askPending = true;
      if (asking) { askAgain = true; return asking; }
      asking = (async () => {
        do { askAgain = false; await askDue(); } while (askAgain);
      })().catch((e) => say(`scheduled tasks: asking the user: ${(e && e.message) || e}`)).finally(() => { asking = null; });
      return asking;
    }
    /* An ask waiting for a window is tried once more windows are connected than at the last try, or once that try is
       askRetryMs old. */
    const askTimer = setInterval(() => {
      if (!askPending || asking) return;
      const windows = Number(safe(() => api.windows())) || 0;
      if (!(windows > 0)) { askTried = { at: askTried.at, windows: 0 }; return; }
      if (windows > askTried.windows || now() - askTried.at >= askRetryMs) askSoon();
    }, Number(opts.askMs) > 0 ? Number(opts.askMs) : ASK_MS);
    if (typeof askTimer.unref === 'function') askTimer.unref();

    /* ---------- the wakes that wait for a turn or a window ---------- */
    const settleMs = Number.isFinite(opts.settleMs) ? opts.settleMs : opts.deliver && typeof opts.deliver === 'object' && Number.isFinite(opts.deliver.settleMs) ? opts.deliver.settleMs
      : require('../engines/codex/wakeup').SETTLE_MS;
    const idleWaits = new Set();
    /* Calls fn once conversation `key` runs no turn and waits for nobody, and settleMs more have passed. */
    function whenIdle(key, fn) {
      let done = false;
      const busy = () => { const r = safe(() => api.record(key)); return !!r && (r.status === 'working' || r.status === 'waiting'); };
      const fire = () => {
        if (done) return;
        done = true;
        idleWaits.delete(entry);
        try { if (sub) sub.dispose(); } catch (_) { /* gone */ }
        clearInterval(poll);
        const t = setTimeout(() => { try { fn(); } catch (e) { say(`scheduled tasks: after the turn of ${key}: ${(e && e.message) || e}`); } }, settleMs);
        if (typeof t.unref === 'function') t.unref();
      };
      const sub = typeof api.onEvent === 'function' ? api.onEvent((x) => { if (x && x.key === key && x.ev && x.ev.type === 'turnEnd') fire(); }) : null;
      const poll = setInterval(() => { if (!busy()) fire(); }, Number(opts.pollMs) > 0 ? Number(opts.pollMs) : 5000);
      if (typeof poll.unref === 'function') poll.unref();
      const entry = { stop: () => { done = true; try { if (sub) sub.dispose(); } catch (_) { /* gone */ } clearInterval(poll); } };
      idleWaits.add(entry);
      if (!busy()) fire();
    }
    /* More windows than before: the wakes that wait are tried now. */
    let windowsWere = Number(safe(() => api.windows())) || 0;
    const windowTimer = setInterval(() => {
      const n = Number(safe(() => api.windows())) || 0;
      if (n > windowsWere) scheduler.wakeWindows();
      windowsWere = n;
    }, Number(opts.askMs) > 0 ? Number(opts.askMs) : ASK_MS);
    if (typeof windowTimer.unref === 'function') windowTimer.unref();

    /* What the host knows of the conversation behind a model's request. */
    function conversationOf(key) {
      let rec = null;
      try { rec = typeof api.record === 'function' ? api.record(key) : null; } catch (_) { rec = null; }
      let row = null;
      if (!rec) { try { row = (api.sessions() || []).find((r) => r && typeof api.hostKeyOf === 'function' && api.hostKeyOf(r.sourceId, r.sessionId) === key) || null; } catch (_) { row = null; } }
      const cwd = String((rec && rec.cwd) || (row && row.cwd) || '');
      const title = String((rec && rec.title) || (row && row.title) || '');
      let permission = '';
      try { permission = typeof opts.permissionOf === 'function' ? String(opts.permissionOf(key) || '') : String((rec && rec.permission && rec.permission.mode) || ''); } catch (_) { permission = ''; }
      let t = { state: 'unknown', of: '' };
      try { if (cwd && path.isAbsolute(cwd)) t = trustOf(cwd); } catch (_) { t = { state: 'unknown', of: '' }; }
      const trust = { trusted: t.state === 'trusted', realPath: String(t.of || ''), at: (opts.now || Date.now)() };
      return { cwd: path.isAbsolute(cwd) ? cwd : '', title, permission, trust, trusted: t.state === 'untrusted' ? false : t.state === 'trusted' ? true : null };
    }
    /* ---------- where a model's task sends ---------- */
    const registry = require('../engines/registry');
    const closedTempHere = opts.closedTemporary || ((engine, id) => require('./closed-temps').closedTemporary(engine, id));
    /* The engine of `id`, a source id as the messages list gives it or an engine id; '' for neither. */
    const engineNamed = (id) => (registry.bySource(id) || registry.byId(id) || {}).id || '';
    /* Conversation `given` (`<source id>:<session id>`) for a task conversation `caller` asks for: one of the host's
       session table, archived or not, not a closed temporary one, in a folder no window marked untrusted. */
    async function conversationTarget(given, caller, conv) {
      const i = given.indexOf(':');
      const engine = i > 0 ? engineNamed(given.slice(0, i)) : '';
      const sid = i > 0 ? given.slice(i + 1) : '';
      const unknown = `target-unknown: Agent Tower lists no conversation ${given} on this machine; list the conversations and give a key the list gives`;
      if (!engine || !sid || /[\s:]/.test(sid)) return { refused: unknown };
      const key = `${engine}:${sid}`;
      const caseless = engine === 'claude';
      const same = (a, b) => (caseless ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
      if (same(key, caller)) return { target: Object.assign({ kind: 'conversation', key: caller, engine: caller.slice(0, caller.indexOf(':')), sessionId: caller.slice(caller.indexOf(':') + 1), cwd: String(conv.cwd || '') }, conv.title ? { title: String(conv.title) } : {}), permission: conv.permission, trust: conv.trust };
      try { if (typeof api.relist === 'function') await api.relist(); } catch (_) { /* the rows listed before */ }
      let rows = [];
      try { rows = api.sessions() || []; } catch (_) { rows = []; }
      const row = rows.find((r) => r && r.engine === engine && same(r.sessionId, sid));
      if (!row) return { refused: unknown };
      const hostKey = `${engine}:${row.sessionId}`;
      if (safe(() => closedTempHere(engine, row.sessionId)) === true) return { refused: `target-gone: the conversation ${given} is temporary and waits to be deleted` };
      const c = conversationOf(hostKey);
      if (c.trusted === false) return { refused: `untrusted: the user does not trust ${c.cwd || 'the folder'} of the conversation ${given}` };
      return { target: Object.assign({ kind: 'conversation', key: hostKey, engine, sessionId: row.sessionId, cwd: c.cwd }, c.title ? { title: c.title } : {}), permission: c.permission, trust: c.trust };
    }
    /* A new conversation each time in folder `aim.cwd`, of agent `aim.agent` or the asking conversation's, with the
       agent's own model, effort and mode, as the form starts a task of the user's. One whose new conversations would
       run every tool without asking is kept as such (`unasked`, no mode recorded), for the user's approval to say so;
       any other is held to the asking conversation's mode where the agent is its own (their modes compare), else to
       running not every tool without asking. */
    async function newTarget(aim, caller, conv) {
      if (store.enabled().newConversations !== true) return { refused: require('../schedules/scheduler').NEW_OFF };
      const own = caller.slice(0, caller.indexOf(':'));
      const engine = aim.agent ? engineNamed(aim.agent) : own;
      const d = registry.byId(engine);
      if (!d || !d.inHost || !d.settingsDeclared) return { refused: `agent: ${JSON.stringify(String(aim.agent || engine).slice(0, 40))} is no agent whose conversations Agent Tower starts; give one of ${registry.ENGINES.filter((x) => x.inHost && x.settingsDeclared).map((x) => registry.sourceIdOf(x.id)).join(', ')}` };
      let here = null;
      try { here = typeof api.programHere === 'function' ? await api.programHere(engine) : null; } catch (_) { here = null; }
      if (here === false) return { refused: `agent-missing: ${d.label}'s program is not on this machine` };
      const cwd = path.resolve(aim.cwd);
      let dir = false;
      try { dir = require('fs').statSync(cwd).isDirectory(); } catch (_) { dir = false; }
      if (!dir) return { refused: `folder: ${cwd} is not a folder on this machine` };
      const target = Object.assign({ kind: 'new', engine, cwd, settings: { model: '', effort: '', permissionMode: '' } }, aim.temporary ? { temporary: true } : {});
      const why = newFault(target, null);
      if (why && !why.startsWith('unasked-unconfirmed')) return { refused: why };
      let starts = '';
      try { starts = typeof opts.startsIn === 'function' ? String((await opts.startsIn(engine, cwd)) || '') : ''; } catch (_) { starts = ''; }
      const unasked = !!why || (!!starts && permissionModes.wider(engine, starts, ''));
      if (unasked) return { target, permission: '', unasked: true, trust: trustNow(cwd) };
      return { target, permission: engine === own ? String(conv.permission || '') : '', trust: trustNow(cwd) };
    }
    const targetFor = (aim, caller, conv) => (aim.kind === 'new' ? newTarget(aim, caller, conv || {}) : conversationTarget(String(aim.key || ''), caller, conv || {}));

    const checks = createScheduleChecks(api, { confirmMs: opts.confirmMs, pollMs: opts.pollMs, log: say });
    const requests = createScheduleRequests({
      dir: path.join(store.root, 'requests'),
      scheduler,
      confirm: (key, op, call, details) => {
        const i = key.indexOf(':');
        return checks.madeRequest(key.slice(i + 1), key.slice(0, i), op, call, details);
      },
      conversationOf,
      targetFor,
      commandFor,
      remove: removedFor,
      enabled: () => store.enabled().enabled === true,
      now: opts.now,
      log: say,
      pollMs: opts.requestPollMs,
      onSweep: () => checks.forget(),
    });
    requests.start();

    /* The folders are made by the first task; one a window made for its switch is checked now. */
    const why = require('fs').existsSync(store.root) ? store.ready() : '';
    if (why) say(`scheduled tasks: ${store.root} cannot be used: ${why}`);
    scheduler.start();
    /* The entry as the first pass leaves the tasks. */
    Promise.resolve(scheduler.tick()).then(() => entryNow()).catch((e) => say(`scheduled tasks: the entry: ${(e && e.message) || e}`));

    return {
      scheduler,
      requests,
      targetGone,
      entry: () => entryNow(),
      blocked,
      holdsHost: () => holdsNow(),
      onHoldsHost(fn) { holders.add(fn); return { dispose: () => holders.delete(fn) }; },
      setDispatch: (fn) => scheduler.setDispatch(fn),
      archive: () => archiveSoon(),
      temps,
      dispose() {
        clearInterval(archiveTimer);
        clearInterval(askTimer);
        clearInterval(windowTimer);
        for (const w of [...idleWaits]) w.stop();
        idleWaits.clear();
        tempHold.dispose();
        temps.dispose();
        for (const s of subs) s.dispose();
        holders.clear();
        requests.dispose();
        checks.dispose();
        scheduler.stop();
      },
    };
  };
}

module.exports = { create, LIST_CUT_AT, ARCHIVE_MS, STOP_WAIT_MS, ASK_MS, ASK_RETRY_MS };
