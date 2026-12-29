// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The requests the models' scheduled-task tools make (shared/plugin/hooks/scheduling.py writes them for the Codex and
 * OpenCode tools and for Claude Code's schedule-task.py), carried out in the conversation host, which alone changes the
 * tasks (src/schedules/scheduler.js). Each is a file of the folder <base>/schedules/requests/ (`dir`):
 *
 *   <id>.json          { format: 1, id, op, caller, via, call, at, zone? }
 *     op               create, list, update or delete
 *     caller           the host key of the conversation the tool ran in, <engine>:<session id>: Claude Code's from the
 *                      environment its Bash tool gives the script, Codex's from the tool's `thread`, OpenCode's from the
 *                      plugin's context. None of them is believed: see below
 *     via              'tool' or 'command'
 *     call             the tool's parameters as the model gave them (for schedule-task.py, the JSON object it read)
 *     at               when it was written, in epoch milliseconds
 *     zone             the reader's time zone the plugin knows, for a create that names none
 *   <id>.result.json   the answer, written whole: { outcome, reason?, ... } (resultOf() below)
 *
 * The host takes a request by renaming it to <id>.json.taken, so it is carried out once, reads it without following a
 * link, and answers it once it has confirmed that the conversation named as `caller` made that very call
 * (confirm(): checks.js createScheduleChecks(), from the conversation's own events): a process that writes a request in
 * another conversation's name finds no such call there and is refused. Only then is the request made of the scheduler
 * `by` { kind: 'model', key: caller, title } with what the host knows of that conversation (conversationOf(): its
 * folder, its title, its permission mode and its folder's trust). Where the task sends is the host's to work out too
 * (targetFor(aim, caller, conversation), aimOf() of the parameters): with neither `to` nor `new_in`, the conversation
 * that asked; with `to`, the conversation of that key, and with `new_in`, a new conversation in that folder each time,
 * each as the host finds it (src/agent-host/schedules.js), which gives the target with the permission mode and trust
 * the task keeps for it, or why not. The scheduler holds a model to its own rules (its file header); this file only
 * turns the tool's parameters into the scheduler's and its answers into the tools'.
 *
 * The parameters (the same for every agent; Codex's tools also take `thread`):
 *   create   name, prompt, one of every_minutes, cron and at (YYYY-MM-DDTHH:MM in tz), tz, catch_up,
 *            expires_in_days (days from the request, more than 0 and at most MAX_DAYS, or 0 for no end; no end when
 *            left out), max_run_minutes; and where it sends:
 *            to (a conversation's key, <source id>:<session id>, as the messages list gives it), or new_in (an absolute
 *            folder) with agent (a source id or engine id; the asking conversation's when left out) and temporary;
 *            command for a task that runs one (the path of a script file, then plain arguments,
 *            src/schedules/model-command.js) and wakes where it sends with its result, prompt then the message the
 *            result comes after, with cwd (an absolute folder, this conversation's or one in it; this conversation's
 *            when left out), timeout_minutes (1 to 1,440, 30 when left out) and wake_when (failure, output or always,
 *            failure when left out), which the host checks (deps.commandFor)
 *   update   id, revision (the current one when left out), and any of create's: to or new_in sends it elsewhere;
 *            command, cwd, timeout_minutes and wake_when only of a task that runs a command
 *   delete   id: the scheduler removes a task the caller made ({ outcome: 'deleted' }) and stops one that only sends to
 *            it ({ outcome: 'stopped', status, waitsForUser }: true while it waits for the user to delete it or keep it)
 *   list     nothing
 *
 * A request older than MAX_AGE_MS when taken is refused as stale; the tool waits less than that. What is left behind (an
 * answer no tool read, a request taken by a host that stopped) is removed after LEFT_MS. start() watches the folder and
 * looks again every pollMs, without making it: the tools make it.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { readJson, writeJson } = require('../schedules/store');

const FORMAT = 1;
const OPS = Object.freeze(['create', 'list', 'update', 'delete']);
/* The engines a request's caller can be one of (src/engines/registry.js). */
const ENGINES = require('../engines/registry').ENGINE_IDS;
const REQUEST = /^([0-9a-f][0-9a-f-]{7,63})\.json$/;
const TAKEN = '.taken';
const RESULT = '.result.json';
const MAX_AGE_MS = 60e3;
const LEFT_MS = 2 * 60e3;
const POLL_MS = 2000;
const SWEEP_MS = 60e3;
/* The most days a model's task may say it lasts. A task's life has no limit; this only keeps its end a date that every
   reader of it here takes: of a four-digit year, as toISOString() writes years up to 9999, and far inside what a
   JavaScript Date holds, past which toISOString() and the time formats throw. */
const MAX_DAYS = 1e6;
const DAY_MS = 24 * 3600e3;
/* The parameters each op takes, besides Codex's `thread`. */
const SCHEDULE_PARAMS = Object.freeze(['every_minutes', 'cron', 'at']);
/* The parameters that say where a task sends (aimOf()). */
const TARGET_PARAMS = Object.freeze(['to', 'new_in', 'agent', 'temporary']);
/* The parameters of a task that runs a command. */
const COMMAND_PARAMS = Object.freeze(['command', 'cwd', 'timeout_minutes', 'wake_when']);
const WAKE_WHEN = Object.freeze(['failure', 'output', 'always']);
const TASK_PARAMS = Object.freeze(['name', 'prompt', ...SCHEDULE_PARAMS, 'tz', 'catch_up', 'expires_in_days', 'max_run_minutes', ...TARGET_PARAMS, ...COMMAND_PARAMS]);
const PARAMS = Object.freeze({ create: TASK_PARAMS, update: Object.freeze(['id', 'revision', ...TASK_PARAMS]), delete: Object.freeze(['id']), list: Object.freeze([]) });
const PROMPT_SHOWN = 300;

const refused = (reason) => ({ outcome: 'refused', reason: String(reason).slice(0, 300) });
const iso = (ms) => (Number(ms) > 0 ? new Date(Number(ms)).toISOString().replace(/\.\d{3}Z$/, 'Z') : null);
const given = (call, k) => call[k] !== undefined && call[k] !== null;

/* The scheduler's fields for the tool's parameters `call`, or { refused }. */
function fieldsOf(call, op, { now, zone }) {
  const out = {};
  const unknown = Object.keys(call).filter((k) => k !== 'thread' && given(call, k) && !PARAMS[op].includes(k));
  if (unknown.length) return { refused: `unknown: ${op} takes no ${unknown.join(', ')}` };
  const which = SCHEDULE_PARAMS.filter((k) => given(call, k));
  if (which.length > 1) return { refused: 'schedule: give one of every_minutes, cron and at' };
  if (which[0] === 'every_minutes') {
    if (!Number.isInteger(call.every_minutes)) return { refused: 'schedule: every_minutes is a whole number of minutes' };
    out.schedule = { type: 'every', minutes: call.every_minutes };
  } else if (which[0] === 'cron') out.schedule = { type: 'cron', cron: String(call.cron) };
  else if (which[0] === 'at') out.schedule = { type: 'at', at: String(call.at) };
  else if (op === 'create') return { refused: 'schedule: give one of every_minutes, cron and at' };
  for (const [k, f] of [['name', 'name'], ['prompt', 'prompt']]) {
    if (!given(call, k)) continue;
    if (typeof call[k] !== 'string') return { refused: `${k}: it is text` };
    out[f] = call[k];
  }
  if (given(call, 'tz')) {
    if (typeof call.tz !== 'string') return { refused: 'tz: it is a time zone\'s name, such as America/Los_Angeles' };
    out.tz = call.tz;
  } else if (op === 'create') {
    if (!zone) return { refused: 'tz: name the time zone, such as America/Los_Angeles: Agent Tower does not know the user\'s' };
    out.tz = zone;
  }
  if (given(call, 'catch_up')) {
    if (typeof call.catch_up !== 'boolean') return { refused: 'catch_up: it is true or false' };
    out.catchUp = call.catch_up;
  }
  /* 0 days: no end, which in an update takes the task's end away. */
  if (given(call, 'expires_in_days')) {
    const d = call.expires_in_days;
    if (d === 0) out.expiresAt = null;
    else if (typeof d !== 'number' || !(d > 0) || d > MAX_DAYS) return { refused: `expiry: expires_in_days is a number of days more than 0 and at most ${MAX_DAYS}, or 0 for no end` };
    else out.expiresAt = now() + Math.round(d * DAY_MS);
  }
  if (given(call, 'max_run_minutes')) out.maxRunMinutes = call.max_run_minutes;
  /* A task that runs a command: its line, folder and time limit (out.command, which the host fills in), and when its
     result wakes. */
  const parts = COMMAND_PARAMS.filter((k) => k !== 'command' && given(call, k));
  if (op === 'create' && !given(call, 'command') && parts.length) return { refused: `command: ${parts.join(', ')} go with command, for a task that runs one` };
  if (given(call, 'command')) {
    if (typeof call.command !== 'string') return { refused: 'command: it is text, the path of a script file then plain arguments' };
    out.command = { line: call.command };
    if (op === 'create') out.kind = 'command';
  }
  if (given(call, 'cwd')) {
    if (typeof call.cwd !== 'string' || !path.isAbsolute(call.cwd.trim())) return { refused: 'cwd: it is the absolute path of a folder, this conversation\'s or one in it' };
    out.command = Object.assign(out.command || {}, { cwd: call.cwd.trim() });
  }
  if (given(call, 'timeout_minutes')) {
    if (!Number.isInteger(call.timeout_minutes) || call.timeout_minutes < 1 || call.timeout_minutes > 1440) return { refused: 'timeout_minutes: it is a whole number of minutes from 1 to 1440' };
    out.command = Object.assign(out.command || {}, { timeoutMinutes: call.timeout_minutes });
  }
  if (given(call, 'wake_when')) {
    if (!WAKE_WHEN.includes(call.wake_when)) return { refused: `wake_when: it is one of ${WAKE_WHEN.join(', ')}` };
    out.wake = { when: call.wake_when };
  }
  if (op === 'create') {
    if (!('name' in out)) return { refused: 'name: a task needs its name' };
    if (!('prompt' in out)) return { refused: 'prompt: a task needs its prompt' };
  }
  return out;
}

/* Where the tool's parameters `call` say a task sends: null when they say nothing of it, { kind: 'conversation', key }
   for `to`, { kind: 'new', cwd, agent, temporary } for `new_in` ('' and false when not given), or { refused }. */
function aimOf(call) {
  const c = call && typeof call === 'object' ? call : {};
  const has = (k) => given(c, k);
  if (has('to') && has('new_in')) return { refused: 'target: give to or new_in, not both' };
  if (!has('new_in') && (has('agent') || has('temporary'))) return { refused: 'target: agent and temporary go with new_in' };
  if (has('to')) {
    const key = typeof c.to === 'string' ? c.to.trim() : '';
    if (!key) return { refused: 'target: to is a conversation\'s key, <source id>:<session id>, as the list of conversations gives it' };
    return { kind: 'conversation', key };
  }
  if (!has('new_in')) return null;
  const cwd = typeof c.new_in === 'string' ? c.new_in.trim() : '';
  if (!cwd || !path.isAbsolute(cwd)) return { refused: 'target: new_in is the absolute path of a folder' };
  if (has('agent') && typeof c.agent !== 'string') return { refused: 'target: agent is an agent\'s source id, such as codex' };
  if (has('temporary') && typeof c.temporary !== 'boolean') return { refused: 'target: temporary is true or false' };
  return { kind: 'new', cwd, agent: has('agent') ? c.agent.trim() : '', temporary: c.temporary === true };
}

/* How a schedule reads in the tools' answers. */
function scheduleText(s) {
  if (!s || typeof s !== 'object') return '';
  if (s.type === 'every') return `every ${s.minutes} minutes`;
  if (s.type === 'cron') return `cron "${s.cron}"`;
  if (s.type === 'at') return `once at ${s.at}`;
  return String(s.type || '');
}

/* Conversation `key` (`<engine>:<session id>`) of title `title` as the tools name it to conversation `caller`: this
   conversation, else its title and its key as the list of conversations gives it, `<source id>:<session id>`. */
function conversationText(key, title, caller) {
  const k = String(key || '');
  if (k && k === caller) return 'this conversation';
  const i = k.indexOf(':');
  const registry = require('../engines/registry');
  const source = i > 0 && registry.isEngine(k.slice(0, i)) ? `${registry.sourceIdOf(k.slice(0, i))}:${k.slice(i + 1)}` : k;
  const named = String(title || '').replace(/\s+/g, ' ').trim();
  return named ? `${JSON.stringify(named)} (${source})` : `another conversation (${source})`;
}
/* Where task target `t` sends, as the tools say it to conversation `caller`. */
function targetText(t, caller) {
  const target = t && typeof t === 'object' ? t : {};
  if (target.kind === 'new') {
    const label = require('../engines/registry').labelOf(String(target.engine || '')) || String(target.engine || 'an agent');
    return `a new ${target.temporary === true ? 'temporary ' : ''}conversation in ${target.cwd || 'no folder'} each time (${label})`;
  }
  return conversationText(target.key, target.title, caller);
}

/* A task of the scheduler's list as the tools give it to conversation `caller`: `number` the one the Scheduled tasks view
   shows, by which the user may name it, absent for a task that holds none. A task that runs a command and wakes the
   conversation with its result says so (`kind` command, `wakeWhen`), its `prompt` the message the result comes after. */
function shownTask(item, caller) {
  const t = item.task || {}, s = item.state || {};
  const by = t.createdBy || {};
  const approved = !!t.approval && t.approval.state === 'approved' && t.approval.revision === t.revision;
  return {
    id: t.id, ...(Number.isSafeInteger(item.number) && item.number > 0 ? { number: item.number } : {}), name: t.name, revision: t.revision,
    status: s.status || 'active', pausedReason: s.pausedReason || null,
    approval: approved ? 'approved' : String((t.approval && t.approval.state) || 'pending'),
    madeBy: by.kind === 'model' ? conversationText(by.key, by.title, caller) : 'the user',
    sendsTo: targetText(t.target, caller),
    ...(t.kind === 'command' ? commandShown(t, item) : {}),
    schedule: scheduleText(t.schedule), tz: t.tz || '', catchUp: t.catchUp !== false,
    prompt: String(t.prompt || '').length > PROMPT_SHOWN ? `${String(t.prompt).slice(0, PROMPT_SHOWN - 1)}…` : String(t.prompt || ''),
    next: Array.isArray(item.next) && item.next[0] ? iso(item.next[0].at) : null,
    expiresAt: iso(t.expiresAt),
    lastRun: s.lastRun && s.lastRun.outcome ? { outcome: s.lastRun.outcome, at: iso(s.lastRun.at) } : null,
  };
}

/* What the tools say of a task that runs a command, beside what they say of every task: its command, folder and time
   limit, when its result wakes, whether its command waits for the user's approval of its files again (`again`), and its
   latest run's exit code, log and what became of its result. */
function commandShown(t, item) {
  const c = t.command || {};
  const last = (Array.isArray(item.lastRuns) ? item.lastRuns : []).find((r) => r && r.outcome !== 'dispatched') || null;
  return {
    kind: 'command', command: String(c.line || ''), cwd: String(c.cwd || ''), timeoutMinutes: Number(c.timeoutMinutes) || 0, wakeWhen: String((t.wake && t.wake.when) || ''),
    madeCommand: c.origin === 'model' ? 'a model' : 'the user',
    ...(t.approval && t.approval.again === true && t.approval.state === 'pending' ? { again: 'its files changed since the user approved them; it waits for the user\'s approval again' } : {}),
    lastResult: last ? { outcome: last.outcome, exitCode: last.command && Number.isInteger(last.command.exitCode) ? last.command.exitCode : null,
      log: last.command && last.command.log && !last.command.logGone ? String(last.command.log) : null, wake: last.wake && last.wake.state ? String(last.wake.state) : null } : null,
  };
}

/* The scheduler's list as the tools give it to conversation `caller`: in the order of the tasks' numbers, those that hold
   none after them in the order the list had them. */
function listedTasks(items, caller) {
  const n = (x) => (x && Number.isSafeInteger(x.number) && x.number > 0 ? x.number : Number.MAX_SAFE_INTEGER);
  return (Array.isArray(items) ? items : []).map((x, i) => [x, i]).sort((a, b) => n(a[0]) - n(b[0]) || a[1] - b[1]).map(([x]) => shownTask(x, caller));
}

/*
 * deps:
 *   dir                  the requests folder
 *   scheduler            scheduler.js createScheduler()
 *   confirm(caller, op, call, { at, via })     Promise of whether conversation `caller` made the call
 *   conversationOf(caller)   { cwd, title, permission, trust } of that conversation as the host knows it, or null
 *   targetFor(aim, caller, conversation)   Promise of the target aimOf() result `aim` names for a task conversation
 *                        `caller` asks for: { target, permission, trust, unasked? } (the target as the task keeps it,
 *                        the permission mode and folder trust it keeps for it, and `unasked` true for new conversations
 *                        that would run every tool without asking), or { refused }
 *   enabled()            whether the windows' switch of the scheduled tasks is on
 *   commandFor(given, caller, conversation, before)   Promise of the command of a task that runs one: `given` the
 *                        parameters' { line, cwd, timeoutMinutes } as far as they go, `before` the task's command when
 *                        it changes one; { command, trust } (trust that of its folder), or { refused }
 *   remove(args, by)     the delete, the scheduler's remove() by default: the host stops a command of a task the
 *                        caller made before it goes
 *   now(), log(line), pollMs, sweepMs
 */
function createScheduleRequests(deps) {
  const now = deps.now || Date.now;
  const say = (l) => { try { if (deps.log) deps.log(`scheduled tasks: ${l}`); } catch (_) { /* not logged */ } };
  const dir = deps.dir;
  const pollMs = deps.pollMs || POLL_MS;
  const sweepMs = deps.sweepMs || SWEEP_MS;
  const doing = new Set();
  let watcher = null, poll = 0, sweeper = 0, soon = 0, running = false, gone = false;

  /* The folder, when it is a folder of its own: not a link. */
  const usable = () => { try { const st = fs.lstatSync(dir); return st.isDirectory() && !st.isSymbolicLink(); } catch (_) { return false; } };

  async function answer(req) {
    const op = req.op, caller = req.caller, call = req.call;
    if (now() - Number(req.at) > MAX_AGE_MS) return refused('stale: the request waited too long to be taken; call the tool again');
    let yes = false;
    try { yes = (await deps.confirm(caller, op, call, { at: Number(req.at), via: req.via })) === true; } catch (_) { yes = false; }
    if (!yes) return refused('unconfirmed: Agent Tower did not find this call in the conversation it names');
    if (!deps.enabled()) return refused('off: scheduled tasks are turned off in Agent Tower');
    const conv = (() => { try { return deps.conversationOf(caller) || {}; } catch (_) { return {}; } })();
    const by = { kind: 'model', key: caller, ...(conv.title ? { title: String(conv.title) } : {}), permission: String(conv.permission || ''), ...(conv.trust ? { trust: conv.trust } : {}) };
    const s = deps.scheduler;
    if (op === 'list') {
      if (Object.keys(call).some((k) => k !== 'thread' && given(call, k))) return refused('unknown: list takes no parameters');
      const r = s.list({}, by);
      return r.refused ? refused(r.refused) : { outcome: 'listed', tasks: listedTasks(r.tasks, caller) };
    }
    if (op === 'delete') {
      if (Object.keys(call).some((k) => k !== 'thread' && k !== 'id' && given(call, k))) return refused('unknown: delete takes only id');
      const r = await (typeof deps.remove === 'function' ? deps.remove({ id: String(call.id || '') }, by) : s.remove({ id: String(call.id || '') }, by));
      if (r.refused) return refused(r.refused);
      if (r.deleted) return { outcome: 'deleted', id: String(call.id) };
      return { outcome: 'stopped', id: String(call.id), status: r.state ? r.state.status : '', waitsForUser: r.waitsForUser === true };
    }
    if (conv.trusted === false) return refused('untrusted: the user does not trust this conversation\'s folder');
    const fields = fieldsOf(call, op, { now, zone: typeof req.zone === 'string' ? req.zone : '' });
    if (fields.refused) return refused(fields.refused);
    const aim = aimOf(call);
    if (aim && aim.refused) return refused(aim.refused);
    /* The target the parameters name, as the host finds it, with what the task keeps for it; none for an update that
       leaves it as it is. */
    let found = null;
    if (aim) {
      try { found = typeof deps.targetFor === 'function' ? await deps.targetFor(aim, caller, conv) : { refused: 'target: this host sends a task only to the conversation that asked' }; } catch (e) { found = { refused: `target: ${(e && e.message) || e}` }; }
      if (!found || found.refused) return refused((found && found.refused) || 'target: the host found none');
    }
    let at = found ? Object.assign({}, by, { permission: String(found.permission || '') }, found.trust ? { trust: found.trust } : {}, found.unasked === true ? { unasked: true } : {}) : by;
    const id = String(call.id || '');
    const before = op === 'update' ? (s.list({}, by).tasks || []).find((x) => x.task && x.task.id === id) : null;
    if (op === 'update' && !before) return refused('there is no such task');
    /* A task that runs a command: the host's command, the trust of its folder, and whether the conversation its result
       wakes runs every tool without asking, for the user's approval to say so. */
    const command = fields.kind === 'command' || (op === 'update' && before.task.kind === 'command');
    if (op === 'update' && before.task.kind !== 'command' && ('command' in fields || 'wake' in fields)) return refused('kind-fixed: a task keeps its type; make a new task to change it');
    if (command && (op === 'create' || 'command' in fields)) {
      let c = null;
      try { c = typeof deps.commandFor === 'function' ? await deps.commandFor(fields.command || {}, caller, conv, before ? before.task.command : null) : { refused: 'command-unsupported: this host runs no command a model asks for' }; } catch (e) { c = { refused: `command: ${(e && e.message) || e}` }; }
      if (!c || c.refused) return refused((c && c.refused) || 'command: the host found none');
      fields.command = c.command;
      at = Object.assign({}, at, c.trust ? { trust: c.trust } : {});
    }
    if (command) {
      const t = found ? found.target : before ? before.task.target : { kind: 'conversation', key: caller };
      const mode = String(found ? found.permission || '' : at.permission || '');
      const engine = String((t && (t.engine || String(t.key || '').split(':')[0])) || '');
      if (t && t.kind === 'conversation' && mode && require('../schedules/permission').wider(engine, mode, '')) at = Object.assign({}, at, { unasked: true });
    }
    if (op === 'create') {
      const [engine, sessionId] = [caller.slice(0, caller.indexOf(':')), caller.slice(caller.indexOf(':') + 1)];
      const target = found ? found.target : { kind: 'conversation', key: caller, engine, sessionId, cwd: String(conv.cwd || ''), ...(conv.title ? { title: String(conv.title) } : {}) };
      const r = s.create({ task: Object.assign(fields, { target }) }, at);
      return r.refused ? refused(r.refused) : { outcome: 'submitted', id: r.id, name: fields.name, revision: 1 };
    }
    if (given(call, 'revision') && !Number.isInteger(call.revision)) return refused('revision: it is the whole number schedule_list gives');
    const revision = given(call, 'revision') ? call.revision : before.task.revision;
    const r = s.update({ id, revision, patch: found ? Object.assign(fields, { target: found.target }) : fields }, at);
    if (r.conflict !== undefined) return refused(`conflict: the task is at revision ${r.conflict} now; list it again`);
    if (r.refused) return refused(r.refused);
    const after = (s.list({}, by).tasks || []).find((x) => x.task && x.task.id === id);
    const pending = !!after && after.task.approval && after.task.approval.state === 'pending';
    return { outcome: pending ? 'submitted' : 'changed', id, name: after ? after.task.name : '', revision: r.revision };
  }

  /* Why `req` is not a request of this format, or ''. */
  function fault(req, id) {
    if (!req) return 'unreadable: the request is not a JSON object';
    if (req.format !== FORMAT) return `format: the request is of format ${JSON.stringify(req.format)}, this host reads ${FORMAT}`;
    if (req.id !== id) return 'id: the request names another id than its file';
    if (!OPS.includes(req.op)) return `op: there is no ${JSON.stringify(req.op)}`;
    const k = typeof req.caller === 'string' ? req.caller : '';
    const i = k.indexOf(':');
    if (i < 1 || !ENGINES.includes(k.slice(0, i)) || !/^[^\s:]{1,200}$/.test(k.slice(i + 1))) return 'caller: the request names no conversation';
    if (req.via !== 'tool' && req.via !== 'command') return 'via: neither tool nor command';
    if (!req.call || typeof req.call !== 'object' || Array.isArray(req.call)) return 'call: the request gives no parameters';
    if (!Number.isFinite(Number(req.at)) || Number(req.at) <= 0) return 'at: the request gives no time';
    return '';
  }

  async function handle(name) {
    const m = REQUEST.exec(name);
    if (!m || doing.has(m[1])) return;
    const id = m[1];
    const file = path.join(dir, name), taken = `${file}${TAKEN}`;
    try { fs.renameSync(file, taken); } catch (_) { return; }
    doing.add(id);
    try {
      const req = readJson(taken);
      const why = fault(req, id);
      let out;
      if (why) out = refused(why);
      else { try { out = await answer(req); } catch (e) { say(`a request: ${(e && e.stack) || e}`); out = refused(`failed: ${(e && e.message) || e}`); } }
      if (!gone) {
        try { writeJson(path.join(dir, `${id}${RESULT}`), out); } catch (e) { say(`answering request ${id}: ${(e && e.message) || e}`); }
        if (!why) say(`a ${req.op} request from ${req.caller}: ${out.outcome}${out.reason ? ` (${out.reason})` : ''}`);
      }
    } finally {
      try { fs.unlinkSync(taken); } catch (_) { /* gone */ }
      doing.delete(id);
    }
  }

  function pump() {
    if (!running || !usable()) return;
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return; }
    for (const n of names) if (REQUEST.test(n)) handle(n).catch((e) => say(`a request: ${(e && e.message) || e}`));
  }

  /* Removes the answers no tool read and what a host that stopped left taken. */
  function sweep() {
    if (!usable()) return;
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return; }
    for (const n of names) {
      if (!n.endsWith(RESULT) && !n.endsWith(TAKEN) && !n.endsWith('.tmp')) continue;
      const m = /^([0-9a-f][0-9a-f-]{7,63})\./.exec(n);
      if (m && doing.has(m[1])) continue;
      const p = path.join(dir, n);
      try { const st = fs.lstatSync(p); if (now() - st.mtimeMs > LEFT_MS) fs.unlinkSync(p); } catch (_) { /* gone */ }
    }
  }

  const pumpSoon = () => {
    if (soon || !running) return;
    soon = setTimeout(() => { soon = 0; pump(); }, 20);
    if (typeof soon.unref === 'function') soon.unref();
  };
  const unwatch = () => { if (!watcher) return; try { watcher.close(); } catch (_) { /* closed */ } watcher = null; };
  const watch = () => {
    if (watcher || !usable()) return;
    try {
      const w = fs.watch(dir, pumpSoon);
      watcher = w;
      w.on('error', () => { if (watcher === w) unwatch(); });
    } catch (_) { watcher = null; }
  };

  return {
    dir,
    start() {
      if (running || gone) return;
      running = true;
      watch();
      poll = setInterval(() => { watch(); pump(); }, pollMs);
      if (typeof poll.unref === 'function') poll.unref();
      sweeper = setInterval(() => { sweep(); if (typeof deps.onSweep === 'function') { try { deps.onSweep(); } catch (_) { /* its own */ } } }, sweepMs);
      if (typeof sweeper.unref === 'function') sweeper.unref();
      pump();
    },
    pump,
    sweep,
    handling: () => doing.size,
    dispose() {
      gone = true;
      running = false;
      clearInterval(poll);
      clearInterval(sweeper);
      clearTimeout(soon);
      unwatch();
    },
  };
}

module.exports = { createScheduleRequests, fieldsOf, aimOf, shownTask, commandShown, targetText, conversationText, listedTasks, scheduleText, FORMAT, OPS, PARAMS, COMMAND_PARAMS, MAX_AGE_MS, LEFT_MS, MAX_DAYS };
