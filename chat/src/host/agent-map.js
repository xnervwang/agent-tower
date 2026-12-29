// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map of one conversation: what it started that is still running, which the chat page's background pill
 * counts and the dialog it opens lists (media/chat.js). It holds the conversation's own row (`me`). The session
 * manager's snapshot (src/host/session-manager.js) gives the shell commands the agent moved to the background
 * (`background`) and the subagents it runs (`subagents`); the last scan of /proc (src/host/detached.js for OpenCode,
 * the conversation's detached() for Codex) gives the commands that left the agent (`detached`), OpenCode's `opencode
 * run`s (`runs`) and Codex's `codex exec`s (`codexExec`). A Codex conversation also has its wake-up (`wakeups`,
 * src/engines/codex/wakeup.js) and its goal (`goal`, src/engines/codex/goals.js), which the host passes in. Nothing
 * here reads the disk but taskOutputOf(), which reads the end of the file a background command's output goes to, for
 * its details on the page.
 *
 * `codexExec`, `wakeups` and `goal` are in the map only when it has some, so a map without them has the fields it
 * always had. Each list is oldest first. In each entry of background, detached, runs, codexExec and subagents:
 *
 *   pid       0 for a subagent
 *   command   the command line, '' for a subagent
 *   title     a subagent's title, or the title of a run's session
 *   startMs   when it started; the page shows how long ago that was
 *   stop      how the dialog's Stop button stops it: 'signal' by signal from here (src/host/agent-stop.js), 'engine'
 *             through the conversation's engine (Codex's stopBackground and stopDetached), '' when it cannot be stopped
 *             from here
 *
 * A Claude Code conversation's map has more, each list in the map only when it has some (src/engines/claude/
 * background.js and left-running.js, through the session manager):
 *
 *   detached   also the commands the engine itself found left running, each with its `id` and `byWorker` (the session id
 *              of the `claude -p` worker that left it, or '')
 *   workers    its `claude -p` workers: kind 'worker', with `sessionId` and `state` (busy, shell or idle)
 *   sessions   its `claude --bg` sessions, running and ended: kind 'session', with `state` (working,
 *              blocked, done, failed, stopped, died), `detail`, `needs`, `tokens`, `task`, `result`, `costUsd` (null
 *              until known), `costPending` (true while the engine still waits for the cost of one that ended), `endMs`
 *              and `ended`
 *   scheduled  the prompts it scheduled: { key, kind: 'scheduled', id, prompt, cron, recurring, durable, nextMs, firedMs,
 *              armed (whether it will be delivered) }
 *   subagents  also the subagents that ended, each one it waited for too: `ended` true, `status`, `summary` (its report,
 *              '' for none), `endMs`, and
 *              `tokens` when the engine counted them; a running one has its `tokens` so far when the engine counts them,
 *              and `parked` true while it has handed back its report and a command of its own still runs, when the
 *              snapshot says so (its `parked`); either has `transcript`, the file of its own transcript, when the engine
 *              names it, `model`, the model it runs on, when the engine names that, and `backgrounded`, whether its
 *              task runs in the background, once the engine says; a running one also has `progress`, the latest the
 *              engine's progress messages gave ({ step, tool, summary, toolUses },
 *              src/engines/claude/subagent-data.js), once there is any
 *   background a task other than a shell command (a Monitor, a workflow) also has `taskKind`, the engine's kind for it;
 *              one whose `command` is its description has `commandLine`, the command it runs, when the engine gives it;
 *              `outputFile`, the file its output goes to, when the snapshot names it (its `output`), which the page's
 *              details of the task ask taskOutputOf() for
 *
 * A Codex conversation's subagents come from the conversation (src/engines/codex/subagents.js, `subagents` given to
 * mapOf) when it lists them: every one Codex has not archived, finished ones too, each with `dot` (working, waiting,
 * background or stopped), `lastActiveMs`, `unseen` (a reply nobody has read, src/host/codex-map.js) and `source`
 * ('codex', for opening it in a tab).
 *
 * Agent Tower's scheduled tasks that send their prompt to the conversation (`schedules`, from the core through
 * src/host/scheduled-page.js mapPart, shaped by src/scheduled-tasks/page.js) are in the map only when it has some, every
 * agent's conversation alike, and a task alone shows the map as a scheduled prompt does. Each is { key, kind:
 * 'schedule', id (the task's), number (the task's, as the Scheduled tasks view shows it; absent for none), name,
 * revision, dot ('timer' while it will run, 'failed' once the scheduler paused it, else 'idle'), status { text, tone },
 * next { text, zone, local, localZone }, last { text, tone, why, ago } or null,
 * actions (its card's buttons: run, pause or resume, edit, remove), off (why each that cannot be used now cannot),
 * readOnly }.
 *
 * A wake-up is { key, kind: 'wakeup', id (the conversation's), prompt, everyMinutes, nextMs (0 while paused), expiresMs,
 * paused }. The goal is { key: 'goal', kind: 'goal', status, objective, tokensUsed, tokenBudget (0 without a budget),
 * timeUsedSeconds, updatedAt (epoch milliseconds, when Codex last counted the time), actions }: `status` is Codex's,
 * `actions` what the dialog's buttons and the page's goal bar (media/goal-bar.js) may do to it now ('pause', 'resume',
 * 'clear').
 */

const fs = require('fs');
const { dotOf } = require('./plan-asks');

const TYPE = 'agentMap';
/* OpenCode's session/cancel ends the turn of the session it names, and a subagent's session is not one this extension
   opened over ACP, so session/cancel does not stop a subagent; an OpenCode whose conversation stops subagents itself
   (stopsSubagents(), with session/close) has SUBAGENT_STOPS. */
const STOP_BY_KIND = Object.freeze({ command: 'signal', detached: 'signal', run: 'signal', subagent: '' });
/* What an OpenCode conversation with stopsSubagents() stops itself: a subagent, by its session id; the rest of its map
   is stopped by signal where it can be. */
const SUBAGENT_STOPS = Object.freeze({ subagent: 'id' });
/* What a conversation whose engine stops its own work (Codex) can stop: a command Codex still runs after its turn, by
   its id (Codex gives no pid), and one that left Codex or a `codex exec`, by pid. */
const ENGINE_STOPS = Object.freeze({ command: 'id', detached: 'pid', codexExec: 'pid', claudeWorker: 'pid', claudeBg: 'pid' });
/* What a conversation with stopBackground() stops itself by id (Claude Code: its background commands, Monitors, background
   subagents and claude --bg sessions, and its subagents); the rest of its map is stopped by signal where it can be. */
const BACKGROUND_STOPS = Object.freeze({ command: 'id', subagent: 'id', worker: 'id', session: 'id' });
/* A detached command the engine itself reported (it has the id of its background event) is stopped through the engine
   too; one the /proc scan found is stopped by signal. */
const REPORTED_STOPS = Object.freeze({ ...BACKGROUND_STOPS, detached: 'id' });
/* A Codex subagent's dot. */
const SUB_DOTS = Object.freeze(['working', 'waiting', 'background', 'stopped']);
const SESSION_STATES = Object.freeze(['working', 'blocked', 'done', 'failed', 'stopped', 'died']);
const MAX_REPORT = 4000;
const GOAL_ACTIONS = Object.freeze(['pause', 'resume', 'clear']);
const MAX_COMMAND = 1000;
/* The most of a background command's own command line its card's hover shows (`commandLine`). */
const MAX_LINE = 2000;
const MAX_NAME = 200;
/* A goal's objective and a wake-up's prompt, which the dialog shows whole when its card is opened. */
const MAX_TEXT = 10000;
/* The most of the end of a background command's output that its details show. */
const MAX_OUTPUT_TAIL = 64 * 1024;
/* A scheduled task's id, the buttons its card can have, its dots and the tones of its words (src/scheduled-tasks/
   page.js). */
const TASK_ID = /^[0-9a-f]{12}$/;
const SCHEDULE_ACTIONS = Object.freeze(['run', 'pause', 'resume', 'edit', 'remove']);
const SCHEDULE_DOTS = Object.freeze(['timer', 'idle', 'failed']);
const TONES = Object.freeze(['ok', 'busy', 'warn', 'bad']);
const MAX_WORDS = 300;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const str = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const order = (a, b) => a.startMs - b.startMs || a.pid - b.pid || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/* How an entry of `kind` with process `pid` can be stopped: 'signal', 'engine' or ''. Without `signals` (no /proc to
   tell this conversation's processes from the others) nothing is by signal; with `engine` true the conversation's engine
   stops what it can (ENGINE_STOPS), and nothing is by signal; with `engine` a table such as BACKGROUND_STOPS the engine
   stops the kinds it names, and the others are by signal. */
function stopOf(kind, pid, signals = true, engine = false) {
  const table = engine === true ? ENGINE_STOPS : engine && typeof engine === 'object' ? engine : null;
  if (table) {
    const by = table[kind];
    if (by === 'id' || (by === 'pid' && num(pid) > 0)) return 'engine';
    if (engine === true) return '';
  }
  return signals === true && num(pid) > 0 && STOP_BY_KIND[kind] === 'signal' ? 'signal' : '';
}

function entryOf(kind, x, stops) {
  const pid = num(x.pid);
  const id = str(x.id, MAX_NAME);
  const e = { key: `${kind}:${pid}:${id}`, kind, id, pid, command: str(x.command, MAX_COMMAND), title: str(x.title, MAX_NAME),
    startMs: num(x.startMs), stop: stopOf(kind, pid, stops.signals, stops.engine) };
  if (kind === 'run') e.sessionId = str(x.sessionId, MAX_NAME);
  return e;
}

const objects = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const absolute = (p) => /^(?:\/|[A-Za-z]:[\\/])/.test(p);
/* A subagent's transcript, an absolute path the engine named, which its details open. */
const transcriptOf = (b) => { const p = str(b.transcript, 1000); return absolute(p) ? { transcript: p } : {}; };
/* The file a background command's output goes to, an absolute path the snapshot named (its `output`). */
const outputOf = (b) => { const p = str(b.output, 1000); return absolute(p) ? { outputFile: p } : {}; };
/* The model a subagent runs on, as the engine names it (Claude Code's `message.model`), which its details name. */
const subModelOf = (b) => { const m = str(b.model, 200); return m ? { model: m } : {}; };
/* A subagent's `backgrounded`, kept only once the engine has said where its task runs (session-manager.js
   placeOf()). */
const subPlaceOf = (b) => (typeof b.backgrounded === 'boolean' ? { backgrounded: b.backgrounded } : {});
/* A running subagent's `progress`: what the engine's progress messages said of it (Claude Code's:
   { step, tool, summary, toolUses }), which media/claude-subagent-progress.js turns into words for its card, its call's
   row and its details. */
const subProgressOf = (b) => {
  const p = b.progress && typeof b.progress === 'object' ? b.progress : null;
  if (!p) return {};
  const out = {};
  for (const k of ['step', 'tool', 'summary']) if (str(p[k], 2000)) out[k] = str(p[k], 2000);
  if (num(p.toolUses)) out.toolUses = num(p.toolUses);
  return Object.keys(out).length ? { progress: out } : {};
};
const newestLast = (a, b) => (a.endMs || a.startMs) - (b.endMs || b.startMs);
const money = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/* A claude --bg session of the snapshot, running (`ended` false) or ended. */
function sessionOf(b, stops, ended) {
  const e = entryOf('session', { id: b.id, title: b.title, startMs: b.since }, ended ? { signals: false, engine: false } : stops);
  const state = SESSION_STATES.includes(b.state) ? b.state : ended ? 'done' : 'working';
  return { ...e, state, detail: str(b.detail, 300), needs: str(b.needs, 300), tokens: num(b.tokens), task: str(b.task, MAX_TEXT), result: str(b.result, MAX_TEXT),
    costUsd: money(b.costUsd), costPending: ended && money(b.costUsd) === null && b.costPending === true, endMs: ended ? num(b.endedAt) : 0, ended,
    ...(str(b.sessionId, 200) ? { sessionId: str(b.sessionId, 200) } : {}) };
}

/* A Codex subagent of the conversation's subagents(): `unseen` while it has a reply nobody has read, and `source`, the
   agent whose conversation it is, which the dialog opens in a tab. */
function codexSubOf(x, stops) {
  const e = entryOf('subagent', { id: x.id, title: x.title, startMs: x.createdMs }, stops);
  /* `threadTitle`: the thread's own name (the engine's `name`), which its card's hover starts with where it is not the
     card's title. */
  return { ...e, dot: SUB_DOTS.includes(x.dot) ? x.dot : 'stopped', lastActiveMs: num(x.lastActiveMs), unseen: x.unseen === true, source: 'codex',
    ...(str(x.name, MAX_NAME) ? { threadTitle: str(x.name, MAX_NAME) } : {}) };
}
const withPid = (v) => objects(v).filter((x) => num(x.pid) > 0);

/* The map's goal for an engine's Goal, or null. */
function goalOf(g) {
  if (!g || typeof g !== 'object') return null;
  const actions = GOAL_ACTIONS.filter((a) => Array.isArray(g.actions) && g.actions.includes(a));
  return { key: 'goal', kind: 'goal', status: str(g.status, 40), objective: str(g.objective, MAX_TEXT), tokensUsed: num(g.tokensUsed),
    tokenBudget: num(g.tokenBudget), timeUsedSeconds: num(g.timeUsedSeconds), updatedAt: num(g.updatedAt), actions };
}

/* The map's wake-ups for the engine's WakeUps, by the conversation they belong to. */
function wakeupsOf(list) {
  const seen = new Set();
  const out = [];
  for (const w of objects(list)) {
    const id = str(w.sessionId, MAX_NAME);
    if (!id || seen.has(id) || typeof w.prompt !== 'string') continue;
    seen.add(id);
    const paused = w.paused === true;
    out.push({ key: `wakeup:${id}`, kind: 'wakeup', id, prompt: str(w.prompt, MAX_TEXT), everyMinutes: num(w.everyMinutes),
      nextMs: paused ? 0 : num(w.nextAt), expiresMs: num(w.expiresAt), paused });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/* The map's scheduled tasks for the core's, in the order given, each once, with only what its card shows: for a task
   that runs a command and wakes this conversation, its command's first characters, the whole command and folder, when
   it wakes the conversation, and its results that wait (src/scheduled-tasks/page.js `command`, `wake`). */
function schedulesOf(list) {
  const out = [];
  const seen = new Set();
  const tone = (v) => (TONES.includes(v) ? v : 'ok');
  for (const x of objects(list)) {
    const id = typeof x.id === 'string' && TASK_ID.test(x.id) ? x.id : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const st = x.status && typeof x.status === 'object' ? x.status : {};
    const nx = x.next && typeof x.next === 'object' ? x.next : {};
    const fq = x.freq && typeof x.freq === 'object' ? x.freq : null;
    const ls = x.last && typeof x.last === 'object' ? x.last : null;
    const cm = x.command && typeof x.command === 'object' && typeof x.command.line === 'string' && x.command.line ? x.command : null;
    const wk = x.wake && typeof x.wake === 'object' && typeof x.wake.text === 'string' && x.wake.text ? x.wake : null;
    const actions = (Array.isArray(x.actions) ? x.actions : []).filter((a, i, all) => SCHEDULE_ACTIONS.includes(a) && all.indexOf(a) === i);
    const off = {};
    if (x.off && typeof x.off === 'object') for (const a of actions) if (typeof x.off[a] === 'string' && x.off[a]) off[a] = str(x.off[a], MAX_WORDS);
    out.push({ key: `schedule:${id}`, kind: 'schedule', id, ...(Number.isSafeInteger(x.number) && x.number > 0 ? { number: x.number } : {}), name: str(x.name, MAX_NAME) || 'Untitled task', revision: num(x.revision),
      dot: SCHEDULE_DOTS.includes(x.dot) ? x.dot : 'idle', status: { text: str(st.text, MAX_WORDS), tone: tone(st.tone) },
      next: { text: str(nx.text, MAX_NAME), zone: str(nx.zone, MAX_NAME), local: str(nx.local, MAX_NAME), localZone: str(nx.localZone, MAX_NAME) },
      ...(fq && typeof fq.text === 'string' && fq.text ? { freq: { text: str(fq.text, MAX_NAME), title: str(fq.title, MAX_WORDS) } } : {}),
      last: ls ? { text: str(ls.text, MAX_NAME), tone: tone(ls.tone), why: str(ls.why, MAX_WORDS), ago: str(ls.ago, 40) } : null,
      ...(cm ? { command: { line: str(cm.line, MAX_NAME), title: str(cm.title, MAX_WORDS), when: str(cm.when, MAX_NAME) } } : {}),
      ...(wk ? { wake: { text: str(wk.text, MAX_WORDS), tone: tone(wk.tone) } } : {}),
      actions, off, readOnly: str(x.readOnly, MAX_WORDS) });
  }
  return out;
}

/*
 * `snapshot` is the session manager's snapshot of the conversation, or null when it is not open, with `asks: true`
 * when its plan asks a question that makes its dot red (src/host/plan-asks.js); `found` the last
 * scan, { detached: [{ pid, command, startedAt }], runs: [{ pid, command, startedAt, sessionId, title }],
 * codexExec: [{ pid, command, startedAt }] }, or the detached list alone. `signals` is whether processes can be stopped
 * by signal on this system; `engine` true when the conversation's engine stops its work instead (src/host/codex-map.js),
 * or the table of the kinds it stops itself (BACKGROUND_STOPS).
 * `goal` is the conversation's Goal or null, `wakeups` its WakeUps, `schedules` the scheduled tasks that send to it.
 * NO_MAP when there is no conversation or nothing of it runs, is set or has a goal.
 */
function mapOf(snapshot, found, { signals = false, engine = false, goal = null, wakeups = [], subagents: listed = null, schedules = [] } = {}) {
  if (!snapshot || typeof snapshot !== 'object') return NO_MAP;
  const stops = { signals, engine };
  const own = objects(snapshot.background);
  const ended = objects(snapshot.ended);
  const scan = Array.isArray(found) ? { detached: found } : found && typeof found === 'object' ? found : {};
  const background = own.filter((b) => b.kind === 'command')
    .map((b) => ({ ...entryOf('command', { id: b.id, pid: b.pid, command: b.title, startMs: b.since }, stops), ...(str(b.taskKind, 40) ? { taskKind: str(b.taskKind, 40) } : {}),
      ...(str(b.command, MAX_LINE) ? { commandLine: str(b.command, MAX_LINE) } : {}), ...outputOf(b) }))
    .sort(order);
  /* A Codex conversation that lists its subagents gives them all, the finished ones too; otherwise those that run, and
     those that ended which the snapshot keeps: the background subagents that ended with a report, and every one of a
     Claude Code conversation's (src/host/session-manager.js keepsEveryEnd()), its `summary` '' without a report. */
  const subagents = Array.isArray(listed) ? objects(listed).filter((x) => str(x.id, MAX_NAME)).map((x) => codexSubOf(x, stops)).sort(order)
    : [...own.filter((b) => b.kind === 'subagent').map((b) => ({ ...entryOf('subagent', { id: b.id, title: b.title, startMs: b.since }, stops),
      ...(num(b.tokens) ? { tokens: num(b.tokens) } : {}), ...transcriptOf(b), ...subModelOf(b), ...subPlaceOf(b), ...(b.parked === true ? { parked: true } : {}),
      ...subProgressOf(b) })).sort(order),
      ...ended.filter((b) => b.kind === 'subagent').map((b) => ({ ...entryOf('subagent', { id: b.id, title: b.title, startMs: b.since }, { signals: false, engine: false }),
        ended: true, status: ['done', 'failed', 'stopped'].includes(b.status) ? b.status : 'done', summary: str(b.summary, MAX_REPORT).trim(), endMs: num(b.endedAt),
        ...(num(b.tokens) ? { tokens: num(b.tokens) } : {}), ...transcriptOf(b), ...subModelOf(b), ...subPlaceOf(b) })).sort(newestLast)];
  const reported = withPid(own.filter((b) => b.kind === 'detached'))
    .map((b) => ({ ...entryOf('detached', { id: b.id, pid: b.pid, command: b.command, title: b.title, startMs: b.since },
      { signals, engine: engine && typeof engine === 'object' ? REPORTED_STOPS : engine }), byWorker: str(b.byWorker, MAX_NAME) }));
  const seen = new Set(reported.map((d) => d.pid));
  const detached = [...reported, ...withPid(scan.detached).filter((d) => !seen.has(num(d.pid)))
    .map((d) => entryOf('detached', { pid: d.pid, command: d.command, startMs: d.startedAt }, stops))].sort(order);
  const runs = withPid(scan.runs)
    .map((r) => entryOf('run', { pid: r.pid, command: r.command, title: r.title, sessionId: r.sessionId, startMs: r.startedAt }, stops)).sort(order);
  const execs = withPid(scan.codexExec).map((d) => entryOf('codexExec', { pid: d.pid, command: d.command, startMs: d.startedAt }, stops)).sort(order);
  /* The claude -p workers and claude --bg sessions a Codex conversation started, which its engine finds: each with the
     name Claude Code gives it, and a session its job id. */
  const claudeWorkers = withPid(scan.claudeWorkers).map((d) => entryOf('claudeWorker', { pid: d.pid, command: d.command, title: d.name, startMs: d.startedAt }, stops)).sort(order);
  const claudeBg = withPid(scan.claudeBg).map((d) => ({ ...entryOf('claudeBg', { id: d.job, pid: d.pid, command: d.command, title: d.name, startMs: d.startedAt }, stops),
    job: str(d.job, MAX_NAME) })).sort(order);
  const workers = own.filter((b) => b.kind === 'worker')
    .map((b) => ({ ...entryOf('worker', { id: b.id, pid: b.pid, command: b.command, title: b.title, startMs: b.since }, stops), sessionId: str(b.sessionId, MAX_NAME),
      state: str(b.state, 40) })).sort(order);
  const sessions = [...ended.filter((b) => b.kind === 'session').map((b) => sessionOf(b, stops, true)),
    ...own.filter((b) => b.kind === 'session').map((b) => sessionOf(b, stops, false))].sort(order);
  const scheduled = scheduledOf(snapshot.scheduled);
  const timers = wakeupsOf(wakeups);
  const tasks = schedulesOf(schedules);
  const target = goalOf(goal);
  if (![background, subagents, detached, runs, execs, claudeWorkers, claudeBg, workers, sessions, scheduled, timers, tasks].some((l) => l.length) && !target) return NO_MAP;
  const me = { title: str(snapshot.title, MAX_NAME), dot: dotOf(snapshot.activity, snapshot.asks) };
  const map = { type: TYPE, shown: true, me, background, detached, runs, subagents };
  if (execs.length) map.codexExec = execs;
  if (claudeWorkers.length) map.claudeWorkers = claudeWorkers;
  if (claudeBg.length) map.claudeBg = claudeBg;
  if (workers.length) map.workers = workers;
  if (sessions.length) map.sessions = sessions;
  if (scheduled.length) map.scheduled = scheduled;
  if (timers.length) map.wakeups = timers;
  if (tasks.length) map.schedules = tasks;
  if (target) map.goal = target;
  return map;
}

/* The map's scheduled prompts for the snapshot's, soonest first. */
function scheduledOf(list) {
  return objects(list).filter((x) => str(x.id, MAX_NAME) && typeof x.prompt === 'string')
    .map((x) => ({ key: `scheduled:${str(x.id, MAX_NAME)}`, kind: 'scheduled', id: str(x.id, MAX_NAME), prompt: str(x.prompt, MAX_TEXT), cron: str(x.cron, 100),
      recurring: x.recurring === true, durable: x.durable === true, nextMs: num(x.until), firedMs: num(x.firedAt), armed: x.armed === true }))
    .sort((a, b) => (a.nextMs || Infinity) - (b.nextMs || Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const NO_MAP = Object.freeze({ type: TYPE, shown: false, me: null, background: Object.freeze([]), detached: Object.freeze([]),
  runs: Object.freeze([]), subagents: Object.freeze([]) });

function find(map, key) {
  if (!map || typeof key !== 'string' || !key) return null;
  if (map.goal && map.goal.key === key) return map.goal;
  for (const list of [map.background, map.detached, map.runs, map.subagents, map.codexExec, map.claudeWorkers, map.claudeBg, map.workers, map.sessions,
    map.scheduled, map.wakeups, map.schedules]) {
    const e = Array.isArray(list) ? list.find((x) => x && x.key === key) : null;
    if (e) return e;
  }
  return null;
}

/* The end of file `file`, at most `max` bytes of it: { text, size (the file's), read (how much of its end text is) }; a
   file not written yet is empty; null when it cannot be read. */
function tailOf(file, max = MAX_OUTPUT_TAIL) {
  let fd = null;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const n = Math.max(0, Math.min(size, Math.floor(max)));
    const buf = Buffer.alloc(n);
    const got = n ? fs.readSync(fd, buf, 0, n, size - n) : 0;
    return { text: buf.subarray(0, got).toString('utf8'), size, read: got };
  } catch (e) {
    return e && e.code === 'ENOENT' ? { text: '', size: 0, read: 0 } : null;
  } finally {
    if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* already closed */ } }
  }
}

/*
 * The answer to the page's 'taskOutput' { key }: the end of the output of background command `key` of `map`, from the
 * file the map names for it (its `outputFile`) and no other, at most `max` bytes: { type: 'taskOutput', key, output,
 * totalBytes, truncated }, or { type, key, error: true } when the map has no such command, names no file for it, or the
 * file cannot be read. `read(file, max)` reads it (tailOf()).
 */
function taskOutputOf(map, key, { read = tailOf, max = MAX_OUTPUT_TAIL } = {}) {
  const k = typeof key === 'string' ? key : '';
  const e = find(map, k);
  const file = e && e.kind === 'command' && typeof e.outputFile === 'string' ? e.outputFile : '';
  const got = file ? read(file, max) : null;
  if (!got || typeof got.text !== 'string') return { type: 'taskOutput', key: k, error: true };
  const size = num(got.size);
  return { type: 'taskOutput', key: k, output: got.text, totalBytes: size, truncated: size > num(got.read) };
}

module.exports = { mapOf, NO_MAP, stopOf, find, taskOutputOf, tailOf, MAX_OUTPUT_TAIL, STOP_BY_KIND, ENGINE_STOPS, BACKGROUND_STOPS, REPORTED_STOPS, SUBAGENT_STOPS, GOAL_ACTIONS,
  SCHEDULE_ACTIONS, TYPE };
