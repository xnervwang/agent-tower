// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map of one conversation: what it started that is still running, which the chat page's background pill
 * counts and the dialog it opens lists (media/chat.js); the layout follows Codex Plus's Agent map. It holds the
 * conversation's own row (`me`). The session manager's snapshot (src/host/session-manager.js) gives the shell commands
 * the agent moved to the background (`background`) and the subagents it runs (`subagents`); the last scan of /proc
 * (src/host/detached.js for OpenCode, the conversation's detached() for Codex) gives the commands that left the agent
 * (`detached`), OpenCode's `opencode run`s (`runs`) and Codex's `codex exec`s (`codexExec`). A Codex conversation also
 * has its wake-up (`wakeups`, src/engines/codex/wakeup.js) and its goal (`goal`, src/engines/codex/goals.js), which the
 * host passes in. Nothing here reads the disk.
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
 * A wake-up is { key, kind: 'wakeup', id (the conversation's), prompt, everyMinutes, nextMs (0 while paused), expiresMs,
 * paused }. The goal is { key: 'goal', kind: 'goal', status, objective, tokensUsed, tokenBudget (0 without a budget),
 * timeUsedSeconds, updatedAt (epoch milliseconds, when Codex last counted the time), actions }: `status` is Codex's,
 * `actions` what the dialog's buttons and the page's goal bar (media/goal-bar.js) may do to it now ('pause', 'resume',
 * 'clear').
 */

const { dotOf } = require('./plan-asks');

const TYPE = 'agentMap';
/* OpenCode's session/cancel ends the turn of the session it names, and a subagent's session is not one this extension
   opened over ACP, so one subagent cannot be stopped on its own: stopping the turn stops its subagents. */
const STOP_BY_KIND = Object.freeze({ command: 'signal', detached: 'signal', run: 'signal', subagent: '' });
/* What a conversation whose engine stops its own work (Codex) can stop: a command Codex still runs after its turn, by
   its id (Codex gives no pid), and one that left Codex or a `codex exec`, by pid. */
const ENGINE_STOPS = Object.freeze({ command: 'id', detached: 'pid', codexExec: 'pid' });
/* What a conversation with stopBackground() stops itself by id (Claude Code: its background commands, Monitors, background
   subagents and claude --bg sessions, and its subagents); the rest of its map is stopped by signal where it can be. */
const BACKGROUND_STOPS = Object.freeze({ command: 'id', subagent: 'id' });
const GOAL_ACTIONS = Object.freeze(['pause', 'resume', 'clear']);
const MAX_COMMAND = 300;
const MAX_NAME = 200;
/* A goal's objective and a wake-up's prompt, which the dialog shows whole when its card is opened. */
const MAX_TEXT = 10000;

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

/*
 * `snapshot` is the session manager's snapshot of the conversation, or null when it is not open, with `asks: true`
 * when its plan asks a question that makes its dot red (src/host/plan-asks.js); `found` the last
 * scan, { detached: [{ pid, command, startedAt }], runs: [{ pid, command, startedAt, sessionId, title }],
 * codexExec: [{ pid, command, startedAt }] }, or the detached list alone. `signals` is whether processes can be stopped
 * by signal on this system; `engine` true when the conversation's engine stops its work instead (src/host/codex-map.js),
 * or the table of the kinds it stops itself (BACKGROUND_STOPS).
 * `goal` is the conversation's Goal or null, `wakeups` its WakeUps. NO_MAP when there is no conversation or nothing of
 * it runs, is set or has a goal.
 */
function mapOf(snapshot, found, { signals = false, engine = false, goal = null, wakeups = [] } = {}) {
  if (!snapshot || typeof snapshot !== 'object') return NO_MAP;
  const stops = { signals, engine };
  const own = objects(snapshot.background);
  const scan = Array.isArray(found) ? { detached: found } : found && typeof found === 'object' ? found : {};
  const background = own.filter((b) => b.kind === 'command')
    .map((b) => entryOf('command', { id: b.id, pid: b.pid, command: b.title, startMs: b.since }, stops)).sort(order);
  const subagents = own.filter((b) => b.kind === 'subagent')
    .map((b) => entryOf('subagent', { id: b.id, title: b.title, startMs: b.since }, stops)).sort(order);
  const detached = withPid(scan.detached).map((d) => entryOf('detached', { pid: d.pid, command: d.command, startMs: d.startedAt }, stops)).sort(order);
  const runs = withPid(scan.runs)
    .map((r) => entryOf('run', { pid: r.pid, command: r.command, title: r.title, sessionId: r.sessionId, startMs: r.startedAt }, stops)).sort(order);
  const execs = withPid(scan.codexExec).map((d) => entryOf('codexExec', { pid: d.pid, command: d.command, startMs: d.startedAt }, stops)).sort(order);
  const timers = wakeupsOf(wakeups);
  const target = goalOf(goal);
  if (!background.length && !subagents.length && !detached.length && !runs.length && !execs.length && !timers.length && !target) return NO_MAP;
  const me = { title: str(snapshot.title, MAX_NAME), dot: dotOf(snapshot.activity, snapshot.asks) };
  const map = { type: TYPE, shown: true, me, background, detached, runs, subagents };
  if (execs.length) map.codexExec = execs;
  if (timers.length) map.wakeups = timers;
  if (target) map.goal = target;
  return map;
}

const NO_MAP = Object.freeze({ type: TYPE, shown: false, me: null, background: Object.freeze([]), detached: Object.freeze([]),
  runs: Object.freeze([]), subagents: Object.freeze([]) });

function find(map, key) {
  if (!map || typeof key !== 'string' || !key) return null;
  if (map.goal && map.goal.key === key) return map.goal;
  for (const list of [map.background, map.detached, map.runs, map.subagents, map.codexExec, map.wakeups]) {
    const e = Array.isArray(list) ? list.find((x) => x && x.key === key) : null;
    if (e) return e;
  }
  return null;
}

module.exports = { mapOf, NO_MAP, stopOf, find, STOP_BY_KIND, ENGINE_STOPS, BACKGROUND_STOPS, GOAL_ACTIONS, TYPE };
