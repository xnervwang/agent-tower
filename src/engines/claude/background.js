// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation leaves running or scheduled after its turn, for mapper.js: its background tasks, the
 * prompts it scheduled, and the `claude --bg` sessions it started.
 *
 * Background tasks. The program reports them in system messages (2.1.346):
 *   task_started              { task_id, tool_use_id, task_type, description, is_backgrounded, prompt?, owned_by_subagent? }
 *   task_updated              { task_id, patch: { status, end_time, is_backgrounded? } }
 *   task_progress             { task_id, tool_use_id, description, usage, last_tool_name } (a subagent's latest step)
 *   task_notification         { task_id, tool_use_id, status: 'completed' | 'failed' | 'stopped', summary, output_file,
 *                               summary_is_report? } once a task has ended
 *   background_tasks_changed  { tasks: [{ task_id, task_type, description, start_time, subagent_type? }] }, the whole list
 *                               of tasks running in the background, each time it changes
 * task_type is 'local_bash' for a Bash call run in the background and for a Monitor, and 'local_agent' for a subagent.
 * A foreground command that runs for a few seconds is a task too, with is_backgrounded false; it never reaches the list
 * and is left out. An Agent call the program runs asynchronously answers at once ("Async agent launched", isAsync in
 * the result) and its report comes in the task_notification's summary, whole, with summary_is_report set.
 *
 * The list arrives before the task_started of a new task, so a task the list names is pending at once and its
 * `background` event waits for the task_started that names the tool call it came from; a task the list drops has ended.
 *
 * Scheduled prompts. CronCreate, ScheduleWakeup and CronDelete send no system message; what they did is in the tool
 * call's result (tool_use_result): CronCreate { id, recurring, durable, nextFireAt, maxAgeMs }, ScheduleWakeup
 * { scheduledFor } or, with stop, { stopped, cancelledWakeups }, CronList { jobs: [{ id, cron, prompt, recurring?,
 * durable, nextFireAt }] }. /loop with an interval schedules a recurring CronCreate, /loop without one a ScheduleWakeup;
 * a conversation has at most one wake-up, a later ScheduleWakeup replacing it. When a prompt fires the program begins
 * a turn of its own with it and sends a command_lifecycle message { state: 'started', wakeup_source } first:
 * 'loop_wakeup' (with scheduled_for) for the wake-up, 'schedule_wakeup' for a CronCreate prompt, which does not say
 * which one; it is taken to be the prompt due nearest to then, and a one-shot one is gone once it fired. A one-shot
 * prompt STALE_MS past its time with no such message is taken as fired too: the program runs prompts only while it is
 * idle, and one that waited for a turn to end fires as that turn ends. A recurring prompt's next time is worked out from
 * its cron expression, in the local time zone, shifted by the fixed offset the program gave it. Prompts other than
 * durable ones die with the process; durable ones are kept in the project's .claude/scheduled_tasks.json
 * (durableJobs()).
 *
 * `claude --bg` sessions. The Bash call that starts one prints `backgrounded · <job id>` and hints that name the id again
 * (launchesIn()). The session's record is ~/.claude/jobs/<job id>/state.json: { state: 'working' | 'blocked' | 'done' |
 * 'failed' | 'stopped', detail, needs (what a blocked session waits for), tokens, name, intent (its prompt), output:
 * { result }, sessionId, linkScanPath (its transcript), createdAt, updatedAt, firstTerminalAt, lastTerminalAt }, and
 * while its process runs ~/.claude/sessions/<pid>.json says { kind: 'bg', jobId, status }. Its cost is the last
 * cost-state row ({ totalCostUSD }) of its transcript, written as its process ends. A session whose record says it
 * still works but that has no process and has not been updated for DEAD_AFTER_MS has died.
 *
 * Stopping. createWork's stoppable(id) says what stopping one of these items stops, a task of the program's own or a
 * `claude --bg` session, and stop.js stops it.
 */
const fs = require('fs');
const path = require('path');
const { claudeRecordElsewhere } = require('./machine');

/* How early the program may run a one-shot prompt, and how long after its time one that did not show is dropped. */
const EARLY_MS = 90000;
const STALE_MS = 10 * 60000;
const DEAD_AFTER_MS = 2 * 60000;
/* How long after a session ends its cost is looked for in its transcript. */
const COST_WAIT_MS = 2 * 60000;
const MAX_LABEL = 200;
const MAX_SUMMARY = 4000;
const MAX_OUTPUT_BYTES = 1 << 20;
const TAIL_BYTES = 256 * 1024;
const AGENT_TYPES = /agent/;
const ENDED_STATES = new Set(['done', 'failed', 'stopped']);
const AUTONOMOUS = /^<<autonomous-loop(?:-dynamic)?>>$/;
/* What is kept of a tool call's input, and how many calls and ended tasks are kept. */
const KEPT_INPUT = ['command', 'description', 'cron', 'prompt', 'recurring', 'durable', 'reason', 'stop', 'id'];
const MAX_CALLS = 1000;
const MAX_ENDED = 200;
const SCHEDULED = /Scheduled (one-shot task|recurring job) ([0-9a-f]{8})\b/;
const JOB_ID = /^[0-9a-f]{8}$/;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v) => (typeof v === 'string' ? v : '');
const firstLine = (s) => String(s || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
const clip = (s, n = MAX_LABEL) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
/* A report or a result keeps its lines. */
const cut = (s, n = MAX_SUMMARY) => { const t = String(s || '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const time = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };

/* ---------- cron ---------- */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const FIELDS = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];

function field(text, [lo, hi], names) {
  const out = new Set();
  const val = (s) => {
    const i = names ? names.indexOf(s.toLowerCase()) : -1;
    if (i >= 0) return i + (names === MONTHS ? 1 : 0);
    return /^\d+$/.test(s) ? Number(s) : NaN;
  };
  for (const part of String(text).split(',')) {
    const m = /^(\*|[^/-]+)(?:-([^/]+))?(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    const step = m[3] ? Number(m[3]) : 1;
    let a, b;
    if (m[1] === '*') { a = lo; b = hi; } else { a = val(m[1]); b = m[2] !== undefined ? val(m[2]) : m[3] ? hi : a; }
    if (!(step > 0) || !Number.isInteger(a) || !Number.isInteger(b) || a < lo || b > hi || a > b) return null;
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return out;
}

/* A five-field cron expression (minute hour day-of-month month day-of-week), or null if it is not one. */
function parseCron(expr) {
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const sets = parts.map((p, i) => field(p, FIELDS[i], i === 3 ? MONTHS : i === 4 ? DAYS : null));
  if (sets.some((s) => !s)) return null;
  if (sets[4].has(7)) sets[4].add(0);
  return { minute: sets[0], hour: sets[1], dom: sets[2], month: sets[3], dow: sets[4], anyDom: parts[2] === '*', anyDow: parts[4] === '*' };
}

function dayMatches(c, d) {
  if (!c.month.has(d.getMonth() + 1)) return false;
  const dom = c.dom.has(d.getDate()), dow = c.dow.has(d.getDay());
  if (c.anyDom && c.anyDow) return true;
  if (c.anyDom) return dow;
  if (c.anyDow) return dom;
  return dom || dow;
}

/* The first minute after `after` (epoch ms) that the expression matches, in local time; 0 when none in 400 days. */
function nextCron(expr, after) {
  const c = typeof expr === 'string' ? parseCron(expr) : expr;
  if (!c) return 0;
  const d = new Date(after);
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const end = after + 400 * 86400000;
  while (d.getTime() <= end) {
    if (!dayMatches(c, d)) { d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1); continue; }
    if (!c.hour.has(d.getHours())) { d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); continue; }
    if (c.minute.has(d.getMinutes())) return d.getTime();
    d.setMinutes(d.getMinutes() + 1);
  }
  return 0;
}

/* The last minute at or before `at` that the expression matches, looking back `within` ms at most; 0 when none. */
function prevCron(expr, at, within = 31 * 60000) {
  const c = typeof expr === 'string' ? parseCron(expr) : expr;
  if (!c) return 0;
  const d = new Date(at);
  d.setSeconds(0, 0);
  for (let t = d.getTime(); t >= at - within; t -= 60000) {
    const x = new Date(t);
    if (dayMatches(c, x) && c.hour.has(x.getHours()) && c.minute.has(x.getMinutes())) return t;
  }
  return 0;
}

/* ---------- claude --bg launches ---------- */

const LAUNCH = /^[ \t]*(?:\x1b\[[0-9;]*m)*backgrounded · (?:\x1b\[[0-9;]*m)*([0-9a-f]{8})(?![0-9a-f])/gm;
const HINT = /^(?:\x1b\[[0-9;]*m)*[ \t]*claude (?:attach|logs|stop) ([0-9a-f]{8})[ \t]+(?:open in this terminal|show recent output|stop this session)/gm;

/*
 * The job ids of the `claude --bg` sessions a command's output says it started: each `backgrounded · <id>` line, and
 * each hint line under it (all a launch piped through `tail` keeps) whose job has a record (`known(id)`), since a hint
 * can also be text a command merely printed.
 */
function launchesIn(text, { known = () => true } = {}) {
  const t = String(text || '');
  const out = [];
  let m;
  for (const re of [LAUNCH, HINT]) {
    re.lastIndex = 0;
    while ((m = re.exec(t))) if (!out.includes(m[1]) && (re === LAUNCH || known(m[1]))) out.push(m[1]);
  }
  return out;
}

/* The last cost-state row of a transcript: its totalCostUSD, or null. */
function costOf(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const n = Math.min(size, TAIL_BYTES);
    const buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, size - n);
    const lines = buf.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"cost-state"')) continue;
      try { const r = JSON.parse(lines[i]); if (r && r.type === 'cost-state' && typeof r.totalCostUSD === 'number') return r.totalCostUSD; } catch (_) { /* a cut line */ }
    }
    return null;
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

/*
 * The `claude --bg` sessions of one conversation, read from the records in `dir()` (the conversation's Claude Code
 * folder). add(id) starts watching one; check() reads the records again and returns a `background` event for each
 * session whose state changed: kind 'session', `id` its job id, `status` 'running' (with its `state`, and `needs` when
 * it waits for an answer) until it has ended, then 'done' with `outcome` ('done', 'failed', 'stopped' or 'died'), its
 * `result`, and `costUsd` once its transcript has it.
 */
function createJobs({ dir, now = Date.now, isAlive = alive } = {}) {
  const home = typeof dir === 'function' ? dir : () => dir;
  const watched = new Map();
  const recordOf = (id) => {
    try { return JSON.parse(fs.readFileSync(path.join(home(), 'jobs', id, 'state.json'), 'utf8')); } catch (_) { return null; }
  };
  const liveJobs = () => {
    const out = new Set();
    let names = [];
    try { names = fs.readdirSync(path.join(home(), 'sessions')).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return out; }
    for (const n of names) {
      let d;
      try { d = JSON.parse(fs.readFileSync(path.join(home(), 'sessions', n), 'utf8')); } catch (_) { continue; }
      /* A session of another machine sharing this home folder runs there, where its pid cannot be looked at. */
      if (d && d.kind === 'bg' && typeof d.jobId === 'string' && Number.isInteger(d.pid) && (claudeRecordElsewhere(d.pidDomain) || isAlive(d.pid))) out.add(d.jobId);
    }
    return out;
  };
  const transcriptOf = (d) => {
    if (typeof d.linkScanPath === 'string' && d.linkScanPath) return d.linkScanPath;
    const sid = str(d.sessionId);
    if (!sid) return '';
    try {
      for (const p of fs.readdirSync(path.join(home(), 'projects'))) {
        const f = path.join(home(), 'projects', p, `${sid}.jsonl`);
        if (fs.existsSync(f)) return f;
      }
    } catch (_) { /* no projects folder */ }
    return '';
  };
  const eventOf = (j) => {
    const ev = { type: 'background', id: j.id, kind: 'session', title: j.title, status: j.ended ? 'done' : 'running', at: now(), state: j.state };
    if (j.toolId) ev.toolId = j.toolId;
    if (j.needs) ev.needs = j.needs;
    if (j.tokens) ev.tokens = j.tokens;
    if (j.ended) {
      ev.outcome = j.outcome;
      if (j.result) ev.result = j.result;
      if (j.costUsd !== null) ev.costUsd = j.costUsd;
    }
    return ev;
  };
  const look = (j, live) => {
    const d = recordOf(j.id);
    if (!d || typeof d !== 'object') {
      /* A launch whose record never appeared: the session did not start, or the id was only text a command printed. */
      if (j.ended || live.has(j.id) || now() - j.addedAt <= DEAD_AFTER_MS) return false;
      j.ended = true; j.outcome = 'died'; j.state = 'died'; j.endedAt = now(); j.costUsd = null;
      return true;
    }
    const before = JSON.stringify([j.state, j.needs, j.ended, j.costUsd, j.title]);
    j.title = clip(str(d.name) || firstLine(d.intent) || j.title || `claude --bg ${j.id}`);
    j.tokens = num(d.tokens);
    if (!j.ended) {
      j.state = str(d.state);
      j.needs = j.state === 'blocked' ? clip(d.needs, 300) : '';
      const result = d.output && typeof d.output === 'object' ? d.output.result : d.output;
      if (ENDED_STATES.has(j.state)) {
        j.ended = true; j.outcome = j.state; j.result = cut(result);
        j.endedAt = time(d.lastTerminalAt) || time(d.firstTerminalAt) || now();
      } else if (!live.has(j.id) && now() - (time(d.updatedAt) || j.addedAt) > DEAD_AFTER_MS) {
        j.ended = true; j.outcome = 'died'; j.state = 'died'; j.needs = ''; j.endedAt = now();
      }
    }
    if (j.ended && j.costUsd === null) {
      const file = transcriptOf(d);
      const c = file ? costOf(file) : null;
      if (c !== null) j.costUsd = Math.round(c * 10000) / 10000;
    }
    return before !== JSON.stringify([j.state, j.needs, j.ended, j.costUsd, j.title]);
  };
  return {
    known: (id) => JOB_ID.test(id) && !!recordOf(id),
    /* Starts watching job `id`; returns its first event, or null when it is watched already. */
    add(id, { toolId = '', title = '' } = {}) {
      if (!JOB_ID.test(id) || watched.has(id)) return null;
      const j = { id, toolId, title: clip(title) || `claude --bg ${id}`, state: 'working', needs: '', tokens: 0, ended: false, outcome: '', result: '',
        costUsd: null, endedAt: 0, addedAt: now() };
      watched.set(id, j);
      look(j, liveJobs());
      return eventOf(j);
    },
    check() {
      const out = [];
      const live = liveJobs();
      for (const j of watched.values()) {
        if (j.ended && (j.costUsd !== null || now() - j.endedAt > COST_WAIT_MS)) continue;
        if (look(j, live)) out.push(eventOf(j));
      }
      return out;
    },
    /* The sessions that have not ended. */
    running: () => [...watched.values()].filter((j) => !j.ended),
    /* Whether session `id` is watched and has not ended. */
    isRunning: (id) => { const j = watched.get(String(id || '')); return !!j && !j.ended; },
    /* Whether check() can still learn something. */
    watching: () => [...watched.values()].some((j) => !j.ended || (j.costUsd === null && now() - j.endedAt <= COST_WAIT_MS)),
  };
}

/* The durable prompts the session `sessionId` scheduled in project `cwd` (its .claude/scheduled_tasks.json). */
function durableJobs(cwd, sessionId) {
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(String(cwd || ''), '.claude', 'scheduled_tasks.json'), 'utf8')); } catch (_) { return []; }
  const tasks = d && Array.isArray(d.tasks) ? d.tasks : [];
  return tasks.filter((t) => t && typeof t.id === 'string' && typeof t.cron === 'string' && (!t.createdBySessionId || t.createdBySessionId === sessionId))
    .map((t) => ({ id: t.id, cron: t.cron, prompt: str(t.prompt), recurring: t.recurring === true, durable: true, createdAt: num(t.createdAt), maxAgeMs: num(t.maxAgeMs) }));
}

/* ---------- the work of one conversation ---------- */

/*
 * The mapper feeds it the conversation's tool calls, their results and its system messages, and asks it what is
 * pending. Its answers are AgentEvents (`background`) and, for a subagent whose task ended, { type: 'subagentEnd',
 * toolId, status: 'done' | 'failed' | 'stopped', summary }, which the mapper turns into a `subagent` event.
 */
function createWork({ now = Date.now, jobs = null } = {}) {
  const calls = new Map();
  const tasks = new Map();
  const timers = new Map();
  let order = 0;

  const kindOf = (t) => {
    if (AGENT_TYPES.test(t.type)) return 'agent';
    if (!t.tool && calls.has(t.toolId)) t.tool = calls.get(t.toolId).name;
    return t.tool === 'Monitor' ? 'monitor' : t.type === 'local_bash' || !t.type ? 'shell' : t.type.replace(/^local_/, '');
  };
  const taskOf = (id) => {
    let t = tasks.get(id);
    if (!t) { t = { taskId: id, toolId: '', tool: '', output: '', type: '', title: '', listed: false, background: false, started: false, ended: false, status: '', order: ++order }; tasks.set(id, t); }
    return t;
  };
  const byTool = (toolId) => [...tasks.values()].find((t) => t.toolId === toolId) || null;

  /* The event that the background task `t` runs, once it is known which tool call it came from. */
  const start = (t, out) => {
    if (t.started || t.ended) return;
    t.started = true;
    if (kindOf(t) === 'agent') return;
    out.push({ type: 'background', id: t.toolId || t.taskId, kind: kindOf(t), title: t.title, status: 'running', at: now(), taskId: t.taskId });
  };
  const end = (t, status, summary, out) => {
    if (t.ended) return;
    t.ended = true;
    const gone = [...tasks.values()].filter((x) => x.ended);
    for (const x of gone.slice(0, Math.max(0, gone.length - MAX_ENDED))) tasks.delete(x.taskId);
    const was = t.started;
    if (!was && !t.listed) return;
    const outcome = status === 'killed' ? 'stopped' : status || 'completed';
    if (kindOf(t) === 'agent') {
      out.push({ type: 'subagentEnd', toolId: t.toolId || t.taskId, status: outcome === 'completed' ? 'done' : outcome === 'failed' ? 'failed' : 'stopped', summary: cut(summary) });
      return;
    }
    if (!was) { t.started = true; out.push({ type: 'background', id: t.toolId || t.taskId, kind: kindOf(t), title: t.title, status: 'running', at: now(), taskId: t.taskId }); }
    const ev = { type: 'background', id: t.toolId || t.taskId, kind: kindOf(t), title: t.title, status: 'done', at: now(), taskId: t.taskId, outcome };
    const s = cut(summary);
    if (s && s !== t.title) ev.summary = s;
    const code = /\(exit code (-?\d+)\)/.exec(String(summary || ''));
    if (code) ev.exitCode = Number(code[1]);
    out.push(ev);
  };

  /* Prompts the conversation scheduled. */
  const setTimer = (j) => {
    const prompt = str(j.prompt);
    const t = { id: str(j.id), kind: j.kind, cron: str(j.cron), prompt, label: clip(j.label || firstLine(prompt) || j.cron || 'Scheduled prompt'),
      until: Math.round(num(j.until)), offset: 0, durable: j.durable === true, expiresAt: num(j.expiresAt) };
    if (t.kind === 'loop' && t.cron && t.until) { const base = prevCron(t.cron, t.until); t.offset = base ? t.until - base : 0; }
    if (t.kind === 'wakeUp') for (const [k, x] of timers) if (x.kind === 'wakeUp') timers.delete(k);
    timers.set(t.id || `${t.kind}:${t.until}`, t);
  };
  /* A recurring prompt's time once the one it had has passed: the next match of its cron expression, shifted. */
  const untilOf = (t, at) => {
    if (t.kind === 'loop' && t.cron && !(t.until > at)) {
      const next = nextCron(t.cron, at - t.offset);
      if (next) t.until = next + t.offset;
    }
    return t.until;
  };
  /* CronList's answer is every prompt the session has scheduled; the wake-up is among them as a one-shot job. A job
     there says `durable: false` when it dies with the process and says nothing when it is durable. */
  const fromList = (list) => {
    const old = new Map(timers);
    const wake = [...old.values()].find((x) => x.kind === 'wakeUp');
    timers.clear();
    for (const j of list) {
      if (!j || typeof j.id !== 'string') continue;
      const was = old.get(j.id);
      const isWake = j.recurring !== true && (was ? was.kind === 'wakeUp' : (!!wake && wake.prompt === str(j.prompt)) || AUTONOMOUS.test(str(j.prompt)));
      const label = was ? was.label : isWake && wake ? wake.label : '';
      setTimer({ id: j.id, kind: j.recurring === true ? 'loop' : isWake ? 'wakeUp' : 'timer', cron: j.cron, prompt: j.prompt, label,
        until: num(j.nextFireAt), durable: was ? was.durable : j.durable !== false, expiresAt: was ? was.expiresAt : 0 });
    }
  };

  const launches = (text, toolId, out) => {
    if (!jobs) return;
    for (const id of launchesIn(text, { known: jobs.known })) { const ev = jobs.add(id, { toolId }); if (ev) out.push(ev); }
  };
  const readOutput = (file) => {
    try {
      const st = fs.statSync(file);
      const fd = fs.openSync(file, 'r');
      try { const n = Math.min(st.size, MAX_OUTPUT_BYTES); const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, 0); return b.toString('utf8'); } finally { fs.closeSync(fd); }
    } catch (_) { return ''; }
  };

  return {
    /* A tool call of the conversation or of one of its subagents. */
    call(id, name, input) {
      if (!id) return;
      const kept = {};
      for (const k of KEPT_INPUT) if (input && input[k] !== undefined) kept[k] = typeof input[k] === 'string' ? input[k].slice(0, 2000) : input[k];
      calls.set(String(id), { name: String(name || ''), input: kept, output: '' });
      if (calls.size > MAX_CALLS) calls.delete(calls.keys().next().value);
    },

    /* The result of tool call `id`: `meta` is the message's tool_use_result, `text` the result's text. */
    result(id, { meta = null, text = '', isError = false } = {}) {
      const out = [];
      const call = calls.get(String(id || ''));
      if (!call || isError) return out;
      const r = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};
      const input = call.input;
      const named = call.name === 'CronCreate' && typeof r.id !== 'string' ? SCHEDULED.exec(String(text || '')) : null;
      if (call.name === 'CronCreate' && (typeof r.id === 'string' || named)) {
        /* Without the program's account of the call, its text names the job and says whether it recurs. */
        const recurring = named ? named[1] === 'recurring job' : r.recurring === true;
        setTimer({ id: named ? named[2] : r.id, kind: recurring ? 'loop' : 'timer', cron: input.cron, prompt: input.prompt, until: num(r.nextFireAt) || nextCron(str(input.cron), now()),
          durable: named ? input.durable === true && !/Session-only/.test(String(text)) : r.durable === true, expiresAt: recurring ? now() + (num(r.maxAgeMs) || 30 * 86400000) : 0 });
      } else if (call.name === 'ScheduleWakeup') {
        if (input.stop === true || r.stopped === true) { for (const [k, x] of timers) if (x.kind === 'wakeUp') timers.delete(k); }
        else if (num(r.scheduledFor)) setTimer({ id: '', kind: 'wakeUp', prompt: input.prompt, label: str(input.reason) || (AUTONOMOUS.test(str(input.prompt)) ? '' : firstLine(input.prompt)) || 'Wake-up', until: num(r.scheduledFor) });
      } else if (call.name === 'CronDelete') {
        const del = str(r.id) || str(input.id);
        if (del) timers.delete(del);
      } else if (call.name === 'CronList' && Array.isArray(r.jobs)) {
        fromList(r.jobs);
      } else if (call.name === 'Bash') {
        launches(text, String(id), out);
        if (typeof r.backgroundOutputPath === 'string' && /--bg\b/.test(str(input.command))) call.output = r.backgroundOutputPath;
      }
      if (typeof r.backgroundTaskId === 'string' || typeof r.taskId === 'string') {
        const t = taskOf(r.backgroundTaskId || r.taskId);
        if (!t.toolId) t.toolId = String(id);
        t.tool = t.tool || call.name;
        t.output = t.output || call.output;
      }
      return out;
    },

    /* A system message of the program. */
    system(msg) {
      const out = [];
      const s = msg && msg.subtype;
      if (s === 'task_started' && typeof msg.task_id === 'string') {
        const t = taskOf(msg.task_id);
        t.toolId = str(msg.tool_use_id) || t.toolId;
        const call = calls.get(t.toolId);
        if (call) { t.tool = t.tool || call.name; t.output = t.output || call.output; }
        t.type = str(msg.task_type) || t.type;
        t.title = clip(msg.description) || t.title;
        if (msg.is_backgrounded === true) t.background = true;
        if (t.background || t.listed) start(t, out);
      } else if (s === 'task_updated' && typeof msg.task_id === 'string') {
        const t = tasks.get(msg.task_id);
        const p = msg.patch && typeof msg.patch === 'object' ? msg.patch : {};
        if (t && p.is_backgrounded === true) { t.background = true; start(t, out); }
        if (t && typeof p.status === 'string') t.status = p.status;
      } else if (s === 'task_notification' && typeof msg.task_id === 'string') {
        const t = tasks.get(msg.task_id) || (msg.tool_use_id ? byTool(String(msg.tool_use_id)) : null);
        if (t) {
          if (!t.toolId && msg.tool_use_id) t.toolId = String(msg.tool_use_id);
          if (t.output) launches(readOutput(t.output), t.toolId, out);
          end(t, str(msg.status) || t.status, str(msg.summary), out);
        }
      } else if (s === 'background_tasks_changed' && Array.isArray(msg.tasks)) {
        const listed = new Set();
        for (const x of msg.tasks) {
          if (!x || typeof x.task_id !== 'string') continue;
          listed.add(x.task_id);
          const t = taskOf(x.task_id);
          if (t.ended) continue;
          t.type = t.type || str(x.task_type);
          t.title = t.title || clip(x.description);
          if (t.listed && !t.started) start(t, out);
          t.listed = true;
        }
        for (const t of tasks.values()) if (!listed.has(t.taskId) && (t.listed || t.started) && !t.ended) end(t, t.status, '', out);
      }
      return out;
    },

    /* Whether tool call `toolId` runs as a background task. */
    isBackground(toolId) { const t = byTool(String(toolId || '')); return !!t && (t.background || t.listed) && !t.ended; },

    /*
     * What stopping item `id` stops (stop.js): a task of the program's own in the background, named by the id of its
     * `background` event (its call's id, or its task's id) or, for a subagent, by its call's id, as { kind: 'task',
     * taskId, type } with `type` 'shell', 'monitor' or 'agent'; a `claude --bg` session, named by its job id, as
     * { kind: 'session', jobId }; null for one that has ended, that runs in the foreground of a turn, or that the
     * conversation does not have.
     */
    stoppable(id) {
      const key = String(id || '');
      if (!key) return null;
      const t = tasks.get(key) || byTool(key);
      if (t && !t.ended && (t.background || t.listed)) return { kind: 'task', taskId: t.taskId, type: kindOf(t) };
      if (jobs && typeof jobs.isRunning === 'function' && jobs.isRunning(key)) return { kind: 'session', jobId: key };
      return null;
    },

    /* A scheduled prompt has fired: `source` is the command_lifecycle message's wakeup_source. */
    fired(source) {
      const at = now();
      if (source === 'loop_wakeup') { for (const [k, t] of timers) if (t.kind === 'wakeUp') timers.delete(k); return; }
      if (source !== 'schedule_wakeup') return;
      let best = null;
      for (const [k, t] of timers) {
        if (t.kind === 'wakeUp' || !t.until || t.until > at + EARLY_MS) continue;
        if (!best || Math.abs(t.until - at) < Math.abs(best[1].until - at)) best = [k, t];
      }
      if (best && best[1].kind === 'timer') timers.delete(best[0]);
      else if (best) untilOf(best[1], Math.max(at, best[1].until));
    },

    /* The durable prompts the program took up again from its project's file as it started. */
    scheduled(list) {
      for (const j of Array.isArray(list) ? list : []) {
        if (timers.has(j.id)) continue;
        const at = now();
        const next = nextCron(j.cron, at);
        if (!next) continue;
        const expiresAt = j.recurring && j.maxAgeMs ? (j.createdAt || at) + j.maxAgeMs : 0;
        if (expiresAt && expiresAt <= at) continue;
        setTimer({ id: j.id, kind: j.recurring ? 'loop' : 'timer', cron: j.cron, prompt: j.prompt, until: next, durable: true, expiresAt });
      }
    },

    /* The process has exited: its tasks and its prompts other than durable ones are gone. */
    ended() {
      const out = [];
      for (const t of tasks.values()) if (!t.ended) end(t, 'stopped', '', out);
      for (const [k, t] of timers) if (!t.durable) timers.delete(k);
      return out;
    },

    /* The `claude --bg` sessions' changes, and launches written to the output of a background command since. */
    check() {
      const out = [];
      for (const t of tasks.values()) if (!t.ended && t.output) launches(readOutput(t.output), t.toolId, out);
      if (jobs) out.push(...jobs.check());
      return out;
    },

    /* Whether check() can still learn something. */
    watching() {
      if (jobs && jobs.watching()) return true;
      return [...tasks.values()].some((t) => !t.ended && !!t.output);
    },

    /* The PendingItems of src/engines/contract.js, in the order they began; scheduled prompts by when they are due. */
    pending() {
      const at = now();
      const items = [];
      for (const t of [...tasks.values()].sort((a, b) => a.order - b.order)) {
        if (t.ended || !(t.listed || t.started)) continue;
        const k = kindOf(t);
        items.push({ kind: k === 'agent' ? 'subagent' : k === 'monitor' ? 'monitor' : 'command', label: t.title || t.taskId });
      }
      if (jobs) for (const j of jobs.running()) items.push({ kind: 'subagent', label: j.title });
      const due = [];
      for (const [k, t] of timers) {
        if ((t.expiresAt && t.expiresAt <= at) || (t.kind !== 'loop' && t.until && t.until + STALE_MS < at)) { timers.delete(k); continue; }
        const until = untilOf(t, at);
        due.push(until ? { kind: t.kind, until, label: t.label } : { kind: t.kind, label: t.label });
      }
      due.sort((a, b) => (a.until || Infinity) - (b.until || Infinity));
      return items.concat(due);
    },
  };
}

module.exports = { createWork, createJobs, launchesIn, durableJobs, parseCron, nextCron, prevCron, costOf, EARLY_MS, STALE_MS, DEAD_AFTER_MS };
