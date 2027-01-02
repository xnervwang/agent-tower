// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 * durable ones are not delivered while no process runs the session; they stay pending meanwhile, and a program that
 * resumes the session takes its CronCreate ones up again from the transcript, a wake-up not. The program lists those it
 * took up in its answer to initialize (listedJobs(), Claude Code 2.1.351 and later), which are then its session's
 * prompts; an older program's, and those pending while no program runs, are read from the transcript as the program
 * reads them (sessionJobsIn()). Durable ones are kept in the project's .claude/scheduled_tasks.json (durableJobs()).
 *
 * `claude --bg` sessions. The Bash call that starts one prints `backgrounded · <job id>` and hints that name the id again
 * (launchesIn()). The session's record is ~/.claude/jobs/<job id>/state.json: { state: 'working' | 'blocked' | 'done' |
 * 'failed' | 'stopped', detail, needs (what a blocked session waits for), tokens, name, intent (its prompt), output:
 * { result }, sessionId, linkScanPath (its transcript), createdAt, updatedAt, firstTerminalAt, lastTerminalAt }, and
 * while its process runs ~/.claude/sessions/<pid>.json says { kind: 'bg', jobId, status }. Its cost is the last
 * cost-state row ({ totalCostUSD }) of its transcript, written as its process ends. A session whose record says it
 * still works but that has no process and has not been updated for DEAD_AFTER_MS has died. One the conversation's own
 * Bash or PowerShell call stopped or removed (own-stops.js) is looked at again as that call's result comes, and ends
 * then if the CLI's output says it was stopped or removed, whatever its record or process says yet (createJobs
 * ownStop()): the next look may come only after the turn has ended, and until then the conversation would count as
 * running background work.
 *
 * A subagent the program runs in the background can end twice: it hands back while a command it moved to the background
 * still runs (its task_notification, the program listing that command with the subagent's task as its
 * parent_task_id), and once the command ends the program starts it again under the same task id (the list names it
 * again, then a task_started) until a second task_notification, the one with its report. So the end of a subagent that
 * still has work of its own running in the background waits for that second notice, and a subagent started again after
 * it ended runs again (a `subagent` event, under its title) until it ends again. While it waits so, having handed back,
 * its `subagent` events say `parked: true` (parked()): Claude Code's panel counts it as waiting on that work, not as
 * working.
 *
 * Detached commands and `claude -p` workers (left-running.js). Once the program has started (scheduled(), whose
 * list durableJobs() gives with the conversation's id and folder) the work follows what the conversation started that
 * runs outside Claude Code's processes: on Linux /proc is read soon after each Bash call and every RECHECK_MS while
 * anything is listed; elsewhere the workers whose session ids the conversation's Bash commands gave (workerIdsIn())
 * are looked for in the session records. Each becomes a `background` event (kind 'detached' or 'worker') and a
 * PendingItem.
 *
 * A background command's or monitor's `background` event has the name of the call that started it in full
 * (wholeName()) and its `command`, and `output`, the file the program writes its output to (the result's
 * backgroundOutputPath), once that is known: a page shows the end of that file in the task's details. A result that
 * names the file after the task was said to run says it runs again, with the file.
 *
 * Its event once it has ended (status 'done') has `outcome`, how it ended as the program said: 'completed', 'failed' or
 * 'stopped', from the status of its task_notification, or of its last task_updated when the list dropped it before any
 * notice ('killed' there is 'stopped'). A task the program said nothing of has none: one the list dropped with no
 * status, and one that ended with the process (ended()). Claude Code's panel draws the row of such a task as of unknown
 * end, a quiet dot, apart from the hollow grey ring of a stopped one and the red dot of a failed one.
 *
 * The `claude --bg` sessions a conversation started in an earlier process are found again in its transcript as it
 * starts: a Bash call whose command ran `--bg` and whose result has the program's launch line or hints.
 *
 * Stopping. createWork's stoppable(id) says what stopping one of these items stops, a task of the program's own, a
 * `claude --bg` session, a detached command or a worker, and stop.js stops it.
 */
const fs = require('fs');
const path = require('path');
const { claudeRecordElsewhere } = require('./machine');
const { createTracker } = require('./left-running');
const { shellCommand } = require('../../../chat/src/host/shell-calls');
const { doneIn, stopsSaid, stopsInCommand } = require('./own-stops');

/* How early the program may run a one-shot prompt, and how long after its time one that did not show is dropped. */
const EARLY_MS = 90000;
const STALE_MS = 10 * 60000;
const DEAD_AFTER_MS = 2 * 60000;
/* How long a subagent that handed back while its own command ran waits, once that command has ended, to be started
   again before its end counts. */
const HOLD_MS = 60000;
const SELF_MS = 5000;
/* How long after a session ends and its process is gone its cost is looked for in its transcript, and how often while
   its process still runs: the program writes the cost as the process ends, which can be long after the session's end. */
const COST_WAIT_MS = 2 * 60000;
const COST_EVERY_MS = 30000;
const MAX_LABEL = 200;
/* The most of a background command's or monitor's whole name that is kept (wholeName()), as much as the agent map keeps
   of it (src/host/agent-map.js). */
const MAX_WHOLE = 1000;
const MAX_SUMMARY = 4000;
const MAX_OUTPUT_BYTES = 1 << 20;
const TAIL_BYTES = 256 * 1024;
const AGENT_TYPES = /agent/;
/* The job states after which a `claude --bg` session's work is over, though its process may stay. */
const ENDED_STATES = new Set(['done', 'failed', 'stopped']);
/* How a task ended, from the status its task_notification or its last task_updated gave (the update says 'killed'
   where the notification says 'stopped'). */
const TASK_OUTCOMES = Object.freeze({ completed: 'completed', failed: 'failed', stopped: 'stopped', killed: 'stopped' });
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
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/*
 * The name of a background command or monitor in full. The program names such a task by the start of the description
 * its call was given, ending in "...", while the call has the whole description and the command. The call's
 * description, else its command, replaces a name that is the start of it; a name that is not, or that is all of it, is
 * kept ('').
 */
const ELLIPSIS = /\s*(?:\.\.\.|…)$/;
function wholeName(shown, input) {
  if (!input || typeof input !== 'object') return '';
  const cut = flat(shown), stem = cut.replace(ELLIPSIS, '');
  for (const pick of [input.description, input.command]) {
    if (typeof pick !== 'string' || !pick.trim()) continue;
    const whole = flat(pick);
    if (whole === cut) return '';
    if (!cut || (stem && whole.length > stem.length && whole.startsWith(stem))) return whole;
  }
  return '';
}

/*
 * The session ids of the `claude -p` workers a Bash command started: the id after --resume or --session-id in the
 * command, and the session_id of the stream-json lines it printed. A command that runs `--bg` starts a session, not a
 * worker. The conversation's detached work on Linux finds its workers in /proc without these (left-running.js); on
 * the other systems they are how a worker is found at all.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const WORKER_CMD = /\bclaude\b[^\n|;&]*?\s(?:-p|--print)(?=[\s"']|$)/;
const WORKER_IDS = new RegExp(`(?:--resume|--session-id)[ =]+["']?(${UUID})`, 'gi');
const INIT_ID = new RegExp(`"session_id"\\s*:\\s*"(${UUID})"`, 'gi');
const MAX_WORKER_IDS = 50;
const isWorkerCommand = (command) => !/--bg\b/.test(String(command || '')) && WORKER_CMD.test(String(command || ''));
function workerIdsIn(command, text = '') {
  if (!isWorkerCommand(command)) return [];
  const out = new Set();
  for (const m of String(command).matchAll(WORKER_IDS)) out.add(m[1].toLowerCase());
  for (const m of String(text || '').matchAll(INIT_ID)) { out.add(m[1].toLowerCase()); if (out.size >= MAX_WORKER_IDS) break; }
  return [...out];
}

/* A report or a result keeps its lines. */
const cut = (s, n = MAX_SUMMARY) => { const t = String(s || '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/* The `background` event `ev` of a command or a monitor that ended, with what its end says: `outcome` when the program's
   `status` gives one (TASK_OUTCOMES), `summary` unless it only repeats the title, and `exitCode` when the summary names
   the code it completed with. The replay of a transcript (history.js) gives the same. */
function withEnding(ev, status, summary) {
  const said = TASK_OUTCOMES[status];
  if (said) ev.outcome = said;
  const s = cut(summary);
  if (s && s !== ev.title) ev.summary = s;
  const code = /\(exit code (-?\d+)\)/.exec(String(summary || ''));
  if (code) ev.exitCode = Number(code[1]);
  return ev;
}

/* The kind of a background task by the tool call that started it, for a replay that has no task_type: a Monitor's is
   'monitor', a command's 'shell' (kindOf() in createWork). */
const TASK_TOOLS = Object.freeze({ Bash: 'shell', PowerShell: 'shell', Monitor: 'monitor' });
/* A record's time: Claude Code writes an ISO string; a number is taken as milliseconds since the epoch. */
const time = (v) => { const t = typeof v === 'string' ? Date.parse(v) : typeof v === 'number' ? v : NaN; return Number.isFinite(t) && t > 0 ? t : 0; };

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

/* The transcript of session `sessionId` in Claude Code folder `home`, or '': of copies in several project folders, the
   one the session goes on in (sessions.js liveCopy). */
function transcriptIn(home, sessionId) {
  const sid = str(sessionId);
  if (!home || !/^[0-9a-f-]{36}$/i.test(sid)) return '';
  const found = [];
  try {
    for (const p of fs.readdirSync(path.join(home, 'projects'))) {
      const f = path.join(home, 'projects', p, `${sid}.jsonl`);
      if (fs.existsSync(f)) found.push(f);
    }
  } catch (_) { /* no projects folder */ }
  return found.length > 1 ? require('./sessions').liveCopy(found) : found[0] || '';
}

/* How much of a transcript's end is read for the `claude --bg` sessions it launched. */
const LAUNCH_BYTES = 8 * 1024 * 1024;
const LAUNCH_NEEDLES = ['backgrounded · ', 'claude attach ', 'claude logs ', 'claude stop ', '--bg'];

/*
 * The `claude --bg` sessions transcript `file` says the conversation launched, oldest first: [{ id, toolId }]. A launch is
 * the result of a Bash call whose command ran `--bg` and that has the program's launch line or its hints (launchesIn);
 * a result that only prints such a line, a grep of another transcript say, answers a command without `--bg`.
 */
function launchesInTranscript(file, { known = () => true, maxBytes = LAUNCH_BYTES } = {}) {
  let text = '';
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const n = Math.min(size, maxBytes);
    const buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, size - n);
    text = buf.toString('utf8');
  } catch (_) { return []; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
  return launchesInLines(text, known);
}

/* launchesInTranscript() for `text`, the transcript's lines or a part of them, a cut first or last line left out. */
function launchesInLines(text, known) {
  const bg = new Set();
  const out = [];
  for (const line of text.split('\n')) {
    if (!LAUNCH_NEEDLES.some((s) => line.includes(s))) continue;
    let r;
    try { r = JSON.parse(line); } catch (_) { continue; }
    const content = r && r.message && Array.isArray(r.message.content) ? r.message.content : [];
    for (const b of content) {
      if (!b) continue;
      if (b.type === 'tool_use' && b.input && typeof b.input.command === 'string' && /--bg\b/.test(b.input.command)) bg.add(String(b.id));
      else if (b.type === 'tool_result' && bg.has(String(b.tool_use_id))) {
        const t = typeof b.content === 'string' ? b.content : Array.isArray(b.content) ? b.content.map((c) => (c && typeof c.text === 'string' ? c.text : '')).join('\n') : '';
        for (const id of launchesIn(t, { known })) if (!out.some((x) => x.id === id)) out.push({ id, toolId: String(b.tool_use_id) });
      }
    }
  }
  return out;
}

/* How much of a transcript launchesAround() reads on either side of where it reaches a time, and how much at most to
   find the time of the first whole line from a place in it. */
const AROUND_BEFORE = 256 * 1024;
const AROUND_AFTER = 1024 * 1024;
const PROBE_BYTES = 64 * 1024;
const PROBE_MOST = 4 * 1024 * 1024;
const STAMP = /"timestamp":"([^"]+)"/;
/*
 * launchesInTranscript() for the part of transcript `file` around where it reaches time `atMs`: a session created then,
 * whose launch has long gone past the end launchesInTranscript() reads in a long conversation, is found by where its
 * transcript is at the session's creation, a seek by time over the file's lines (each has its `timestamp`, in the order
 * they were written) that reads a few small parts of it, not the whole file. The launch's Bash call comes just before
 * that time and its result just after.
 */
function launchesAround(file, atMs, { known = () => true } = {}) {
  return aroundOf(file, atMs, known).found;
}
/* launchesAround() with what fromTranscript() keeps of a search that found nothing: `whole`, whether the part read
   ended before the transcript's end, and `size`, the transcript's size then. */
function aroundOf(file, atMs, known) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    /* The time of the first whole line from `off` on, and where that line starts; null where none is found. */
    const stampFrom = (off) => {
      for (let n = PROBE_BYTES; n <= PROBE_MOST; n *= 4) {
        const len = Math.min(n, size - off);
        if (len <= 0) return null;
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, off);
        const nl = off === 0 ? -1 : buf.indexOf(10);
        if (nl < 0 && off !== 0) { if (len < n) return null; continue; }
        const text = buf.toString('utf8', nl + 1);
        const m = STAMP.exec(text);
        if (m) return { at: time(m[1]), start: off + nl + 1 };
        if (len < n) return null;
      }
      return null;
    };
    let lo = 0, hi = size;
    while (hi - lo > PROBE_BYTES) {
      const mid = Math.floor((lo + hi) / 2);
      const s = stampFrom(mid);
      if (!s || !s.at || s.at >= atMs) hi = mid; else lo = mid;
    }
    const from = Math.max(0, lo - AROUND_BEFORE);
    const len = Math.min(size, lo + AROUND_AFTER) - from;
    if (len <= 0) return { found: [], whole: false, size };
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, from);
    let text = buf.toString('utf8');
    if (from > 0) text = text.slice(text.indexOf('\n') + 1);
    return { found: launchesInLines(text, known), whole: lo + AROUND_AFTER < size, size };
  } catch (_) { return { found: [], whole: false, size: 0 }; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
}

/*
 * The `claude --bg` sessions fromTranscript() looked for in vain in a transcript, by the transcript and the session:
 * each maps to the transcript's size then. A transcript only grows, and the lines a later search reads where it reaches
 * the session's creation are the ones read already once that part ended before the transcript's end (aroundOf()'s
 * `whole`), so the session is not looked for there again: most are another conversation's, and every conversation
 * opened looks for every session that runs. A transcript smaller than it was is another file, looked in afresh. At
 * most MISSED_MOST are kept, the oldest dropped first.
 */
const MISSED = new Map();
const MISSED_MOST = 2000;
/* How long after a transcript was last written a session may have been created and still have its launch in it: the
   launch's result, which names the session, is written after the session is created, so a session created later than
   the transcript's last write is not launched in what the transcript holds. The margin is for the two clocks' rounding. */
const CREATED_AFTER_MS = 2000;

/*
 * The `claude --bg` sessions of one conversation, read from the records in `dir()` (the conversation's Claude Code
 * folder). add(id) starts watching one; check() reads the records again and returns a `background` event for each
 * session whose state changed: kind 'session', `id` its job id, `status` 'running' (with its `state`, its `detail` while
 * it works, `needs` when it waits for an answer or for a permission, and the `tokens` it has used) until it has ended, then 'done' with
 * `outcome` ('done', 'failed', 'stopped' or 'died'), its `result`, `endedAt`, and `costUsd` once its transcript has it.
 * Every event has `startedAt` (when the session was created) and `task`, its prompt, and `sessionId`, the session's own
 * id, once its record gives it. ownStop(id, said) reads one again that the conversation stopped or removed itself.
 *
 * `onProcess({ jobId, pid, procStart, sessionId })`, optional, hears the process of this machine that runs a watched
 * session, once for each process its record names: the messages that session sends name only their process, whose record
 * is gone once it ends.
 *
 * tracker(sessionId) gives the follower of the conversation's detached commands and workers (left-running.js
 * createTracker); `track` replaces it, and `transcript` the finding of a session's transcript, for the checks.
 */
function createJobs({ dir, now = Date.now, isAlive = alive, track = null, transcript = transcriptIn, onProcess = null } = {}) {
  const home = typeof dir === 'function' ? dir : () => dir;
  const watched = new Map();
  const recordOf = (id) => {
    try { return JSON.parse(fs.readFileSync(path.join(home(), 'jobs', id, 'state.json'), 'utf8')); } catch (_) { return null; }
  };
  /* The sessions whose process runs, by job id: { pid, procStart, sessionId } of this machine's, null for another's. */
  const liveJobs = () => {
    const out = new Map();
    let names = [];
    try { names = fs.readdirSync(path.join(home(), 'sessions')).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return out; }
    for (const n of names) {
      let d;
      try { d = JSON.parse(fs.readFileSync(path.join(home(), 'sessions', n), 'utf8')); } catch (_) { continue; }
      if (!d || d.kind !== 'bg' || typeof d.jobId !== 'string' || !Number.isInteger(d.pid)) continue;
      /* A session of another machine sharing this home folder runs there, where its pid cannot be looked at. */
      if (claudeRecordElsewhere(d.pidDomain)) out.set(d.jobId, null);
      else if (isAlive(d.pid)) out.set(d.jobId, { pid: d.pid, procStart: str(d.procStart), sessionId: str(d.sessionId) });
    }
    return out;
  };
  /* Tells onProcess of the process that runs session `j`, the first time `live` names it. */
  const heard = (j, live) => {
    const p = typeof onProcess === 'function' ? live.get(j.id) : null;
    if (!p || !p.procStart) return;
    const key = `${p.pid}:${p.procStart}`;
    if (j.proc === key) return;
    j.proc = key;
    try { onProcess({ jobId: j.id, pid: p.pid, procStart: p.procStart, sessionId: p.sessionId || j.sessionId }); } catch (_) { /* the listener's own */ }
  };
  const transcriptOf = (d) => {
    if (typeof d.linkScanPath === 'string' && d.linkScanPath) return d.linkScanPath;
    return transcript(home(), d.sessionId);
  };
  const eventOf = (j) => {
    const ev = { type: 'background', id: j.id, kind: 'session', title: j.title, status: j.ended ? 'done' : 'running', at: now(), state: j.state };
    if (j.toolId) ev.toolId = j.toolId;
    if (j.sessionId) ev.sessionId = j.sessionId;
    if (j.startedAt) ev.startedAt = j.startedAt;
    if (j.task) ev.task = j.task;
    if (j.detail && !j.ended) ev.detail = j.detail;
    if (j.needs) ev.needs = j.needs;
    if (j.tokens) ev.tokens = j.tokens;
    if (j.ended) {
      ev.outcome = j.outcome;
      if (j.result) ev.result = j.result;
      if (j.endedAt) ev.endedAt = j.endedAt;
      if (j.costUsd !== null) ev.costUsd = j.costUsd;
      else if (costMayCome(j)) ev.costPending = true;
    }
    return ev;
  };
  /* Whether the cost of ended session `j` is still looked for: while its process runs, and for COST_WAIT_MS after it is
     gone or the session ended, whichever is later. */
  const costMayCome = (j) => j.costUsd === null && (!j.goneAt || now() - Math.max(j.endedAt, j.goneAt) <= COST_WAIT_MS);
  const look = (j, live) => {
    const d = recordOf(j.id);
    if (!d || typeof d !== 'object') {
      /* A launch whose record never appeared: the session did not start, or the id was only text a command printed. */
      if (j.ended || live.has(j.id) || now() - j.addedAt <= DEAD_AFTER_MS) return false;
      j.ended = true; j.outcome = 'died'; j.state = 'died'; j.endedAt = now(); j.costUsd = null;
      return true;
    }
    const before = JSON.stringify([j.state, j.needs, j.ended, j.costUsd, j.title, j.tokens, j.detail, j.sessionId]);
    j.title = clip(str(d.name) || firstLine(d.intent) || j.title || `claude --bg ${j.id}`);
    if (SESSION_ID.test(str(d.sessionId))) j.sessionId = str(d.sessionId);
    j.tokens = num(d.tokens);
    j.startedAt = time(d.createdAt) || j.startedAt;
    j.task = cut(str(d.intent));
    if (!j.ended) {
      j.state = str(d.state);
      j.detail = clip(d.detail, 300);
      /* A session waiting on a permission prompt keeps the state 'working' and says what it waits for in `needs`. */
      j.needs = j.state === 'blocked' || str(d.needs) ? clip(d.needs, 300) : '';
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
    return before !== JSON.stringify([j.state, j.needs, j.ended, j.costUsd, j.title, j.tokens, j.detail, j.sessionId]);
  };
  return {
    /* The Claude Code folder the records are in. */
    home: () => home(),
    /* The follower of conversation `sessionId`'s detached commands and workers. */
    tracker: (sessionId) => (track ? track(sessionId)
      : createTracker({ sessionId, home: () => home(), now, transcript: (sid) => transcript(home(), sid) })),
    /* The sessions conversation `sessionId`'s transcript says it launched, watched from now on: their first events,
       each with `found` set: they give the session's present state, not a change seen as it happened. */
    fromTranscript(sessionId) {
      const file = transcript(home(), sessionId);
      if (!file) return [];
      const known = (x) => JOB_ID.test(x) && !!recordOf(x);
      const found = launchesInTranscript(file, { known });
      /* In a transcript longer than its end read there, a session that still runs may have been launched before it: each
         one no conversation watches here yet is looked for where the transcript is at its creation (launchesAround),
         unless it was created after the transcript was last written, or was looked for there in vain before (MISSED). */
      let size = 0, written = 0;
      try { const st = fs.statSync(file); size = st.size; written = st.mtimeMs; } catch (_) { size = 0; }
      if (size > LAUNCH_BYTES) {
        const have = new Set(found.map((x) => x.id));
        for (const id of liveJobs().keys()) {
          if (have.has(id) || watched.has(id)) continue;
          const at = time((recordOf(id) || {}).createdAt);
          if (!at || (written && at > written + CREATED_AFTER_MS)) continue;
          const key = `${file}\n${id}`;
          if (MISSED.has(key) && MISSED.get(key) <= size) continue;
          const r = aroundOf(file, at, (y) => y === id && known(y));
          for (const x of r.found) if (!have.has(x.id)) { have.add(x.id); found.push(x); }
          /* The part read can hold other launches of this conversation, which are found whatever is looked for. */
          if (r.whole && !r.found.some((x) => x.id === id)) {
            MISSED.delete(key);
            MISSED.set(key, r.size);
            while (MISSED.size > MISSED_MOST) MISSED.delete(MISSED.keys().next().value);
          }
        }
      }
      const out = [];
      for (const { id, toolId } of found) { const ev = this.add(id, { toolId }); if (ev) out.push({ ...ev, found: true }); }
      return out;
    },
    known: (id) => JOB_ID.test(id) && !!recordOf(id),
    /* Starts watching job `id`; returns its first event, or null when it is watched already. */
    add(id, { toolId = '', title = '' } = {}) {
      if (!JOB_ID.test(id) || watched.has(id)) return null;
      const j = { id, toolId, title: clip(title) || `claude --bg ${id}`, state: 'working', needs: '', detail: '', task: '', tokens: 0, startedAt: 0, ended: false,
        outcome: '', result: '', costUsd: null, endedAt: 0, addedAt: now(), costAt: 0, goneAt: 0, sessionId: '', proc: '' };
      watched.set(id, j);
      const live = liveJobs();
      look(j, live);
      heard(j, live);
      return eventOf(j);
    },
    check() {
      const out = [];
      const live = liveJobs();
      for (const j of watched.values()) {
        if (j.ended) {
          if (j.costUsd !== null || j.noCost) continue;
          if (live.has(j.id)) { j.goneAt = 0; if (now() - j.costAt < COST_EVERY_MS) continue; }
          else {
            if (!j.goneAt) j.goneAt = now();
            /* No cost came: the session's last event says so, without costPending. */
            if (!costMayCome(j)) { j.noCost = true; out.push(eventOf(j)); continue; }
          }
          j.costAt = now();
        }
        const changed = look(j, live);
        heard(j, live);
        if (changed) out.push(eventOf(j));
      }
      return out;
    },
    /* Session `id`, which a command of the conversation's own stopped or removed: its record is read again at once, and
       one the CLI's output says it stopped or removed (`said`, 'stopped' or 'removed'; '' when only the command named
       it) ends now, though its record or process lags behind, as stopped or, removed, as a session whose process died
       (its record is gone). Its event when that changed it, else null; null too for a session not watched here. */
    ownStop(id, said = '') {
      const j = watched.get(String(id || ''));
      if (!j || j.ended) return null;
      const live = liveJobs();
      let changed = look(j, live);
      if (!j.ended && (said === 'stopped' || said === 'removed')) {
        j.ended = true; j.outcome = said === 'stopped' ? 'stopped' : 'died'; j.state = j.outcome; j.needs = ''; j.endedAt = now();
        changed = true;
      }
      heard(j, live);
      return changed ? eventOf(j) : null;
    },
    /* The sessions that have not ended. */
    running: () => [...watched.values()].filter((j) => !j.ended),
    /* Whether session `id` is watched and has not ended. */
    isRunning: (id) => { const j = watched.get(String(id || '')); return !!j && !j.ended; },
    /* Whether check() can still learn something. */
    watching: () => [...watched.values()].some((j) => !j.ended || (j.costUsd === null && !j.noCost)),
  };
}

/*
 * The durable prompts the session `sessionId` scheduled in project `cwd` (its .claude/scheduled_tasks.json), as the
 * program starts. The list also names the conversation and its folder (`session`: { id, cwd }), which is how
 * createWork's scheduled() learns whose work it follows.
 */
function durableJobs(cwd, sessionId) {
  let d = null;
  try { d = JSON.parse(fs.readFileSync(path.join(String(cwd || ''), '.claude', 'scheduled_tasks.json'), 'utf8')); } catch (_) { /* none */ }
  const tasks = d && Array.isArray(d.tasks) ? d.tasks : [];
  const list = tasks.filter((t) => t && typeof t.id === 'string' && typeof t.cron === 'string' && (!t.createdBySessionId || t.createdBySessionId === sessionId))
    .map((t) => ({ id: t.id, cron: t.cron, prompt: str(t.prompt), recurring: t.recurring === true, durable: true, createdAt: num(t.createdAt), maxAgeMs: num(t.maxAgeMs),
      firedAt: num(t.lastFiredAt) }));
  return Object.defineProperty(list, 'session', { value: { id: str(sessionId), cwd: str(cwd) }, enumerable: false });
}

/* How a transcript is read for the prompts of its session (sessionJobsIn()): this many bytes at a time. */
const JOBS_CHUNK = 4 << 20;
const CHAIN_START = Buffer.from('{"parentUuid":');
const LEAF_START = Buffer.from('{"type":"last-prompt"');
const SIDE_KEY = Buffer.from(',"isSidechain":');
const SIDE_TRUE = Buffer.from('"isSidechain":true');
const PARENT_KEY = Buffer.from('"parentUuid":');
const LOGICAL_KEY = Buffer.from('"logicalParentUuid":"');
const UUID_KEY = Buffer.from('"uuid":"');
const CRON_CALL = Buffer.from('"name":"Cron');
const CARRY_AT = Buffer.from(',"attachment":{"type":"session_cron_carry"');
const RESULT_KEY = Buffer.from('"tool_result"');
/* How far into a record its parent and whether it is a subagent's are looked for, when they are not where Claude Code
   writes them. */
const HEAD_BYTES = 512;
const atOffset = (line, key, i) => line.length >= i + key.length && line.compare(key, 0, key.length, i, i + key.length) === 0;

/* Calls take(line) for each line of `file`, first to last, `line` a Buffer without its line end, reading JOBS_CHUNK
   bytes at a time. */
function eachLineSync(file, take) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(JOBS_CHUNK);
    let carry = null;
    for (let pos = 0; ;) {
      const n = fs.readSync(fd, buf, 0, JOBS_CHUNK, pos);
      if (!n) break;
      pos += n;
      const data = carry ? Buffer.concat([carry, buf.subarray(0, n)]) : buf.subarray(0, n);
      let at = 0;
      for (let nl; (nl = data.indexOf(0x0a, at)) >= 0; at = nl + 1) if (nl > at) take(data.subarray(at, nl));
      carry = at < data.length ? Buffer.from(data.subarray(at)) : null;
    }
    if (carry && carry.length) take(carry);
  } finally { fs.closeSync(fd); }
}

/* As eachLineSync(), without blocking: resolves once every line has been taken. */
async function eachLine(file, take) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(JOBS_CHUNK);
    let carry = null;
    for (let pos = 0; ;) {
      const { bytesRead: n } = await fh.read(buf, 0, JOBS_CHUNK, pos);
      if (!n) break;
      pos += n;
      const data = carry ? Buffer.concat([carry, buf.subarray(0, n)]) : buf.subarray(0, n);
      let at = 0;
      for (let nl; (nl = data.indexOf(0x0a, at)) >= 0; at = nl + 1) if (nl > at) take(data.subarray(at, nl));
      carry = at < data.length ? Buffer.from(data.subarray(at)) : null;
    }
    if (carry && carry.length) take(carry);
  } finally { await fh.close(); }
}

/* The parent of the record on `line` ('' for none), the record a compaction's boundary follows (`logical`, its
   logicalParentUuid, '' for none), and whether it is a subagent's; null for a line that is no record of the
   conversation's messages. Claude Code writes parentUuid first and isSidechain after it. */
function linkOf(line) {
  let parent;
  let side;
  if (atOffset(line, CHAIN_START, 0)) {
    const none = line[CHAIN_START.length] === 0x6e;
    const end = none ? CHAIN_START.length + 4 : line.indexOf(0x22, CHAIN_START.length + 1);
    if (end < 0) return null;
    parent = none ? '' : line.toString('latin1', CHAIN_START.length + 1, end);
    const s = none ? end : end + 1;
    side = atOffset(line, SIDE_KEY, s) ? line[s + SIDE_KEY.length] === 0x74 : line.subarray(0, HEAD_BYTES).indexOf(SIDE_TRUE) >= 0;
  } else {
    const head = line.subarray(0, HEAD_BYTES);
    const i = head.indexOf(PARENT_KEY);
    if (i < 0) return null;
    const from = i + PARENT_KEY.length;
    parent = head[from] === 0x22 ? head.toString('latin1', from + 1, Math.max(from + 1, head.indexOf(0x22, from + 1))) : '';
    side = head.indexOf(SIDE_TRUE) >= 0;
  }
  let logical = '';
  if (!parent) {
    const head = line.subarray(0, HEAD_BYTES);
    const i = head.indexOf(LOGICAL_KEY);
    const to = i < 0 ? -1 : head.indexOf(0x22, i + LOGICAL_KEY.length);
    if (to > 0) logical = head.toString('latin1', i + LOGICAL_KEY.length, to);
  }
  return { parent, logical, side };
}

/* The record's own uuid: its last "uuid" key, which Claude Code writes after the message. */
function uuidOf(line) {
  const i = line.lastIndexOf(UUID_KEY);
  if (i < 0) return '';
  const from = i + UUID_KEY.length, to = line.indexOf(0x22, from);
  return to > from ? line.toString('latin1', from, to) : '';
}

/*
 * The prompts of its session only that a program resuming the session from transcript `file` takes up again, as
 * Claude Code 2.1.352 does: those of the branch it goes on with, from the record it resumes at back to the start of
 * the transcript or to the last compaction on that branch (a compact_boundary record, which has no parent). On that
 * branch, a session_cron_carry attachment ({ tasks: [{ id, cron, prompt, createdAt, recurring, maxAgeMs }], ended:
 * [id] }) adds the prompts it carries: a compaction writes one with the prompts the session had then, and Claude Code's
 * panel ends a copy of a conversation (a fork, or the copy a rewind goes on in) with one whose `ended` names the
 * prompts the copy does not keep. A CronCreate call adds the job its result's account (toolUseResult) names, when that
 * job is not durable, and a CronDelete call cancels one; a result that is an error, or a CronCreate result with no
 * account, does nothing. A prompt that a carry on the branch names as ended is not taken up, whether it was
 * scheduled before that carry or after it. The program resumes at `at` when it was started there
 * (--resume-session-at, which a rewind uses) and the transcript has that record. Otherwise it resumes at the record
 * the last last-prompt record names (leafUuid), if no record follows that one; a compaction's boundary counts as
 * following the record it compacted after (logicalParentUuid). Failing both, it resumes at the last record of the
 * transcript that no record follows. A subagent's records (isSidechain) are not on the branch.
 * Returns [{ id, cron, prompt, recurring, durable: false, until, createdAt, maxAgeMs }]. `until` is the time a
 * CronCreate's result named (0 for a carried prompt). `createdAt` is when the prompt was scheduled: the time of its
 * result's record, or of the carry. `maxAgeMs` comes from the result or the carry, undefined when neither gives one.
 * resumed() decides which are still due.
 * Null when the transcript cannot be read. It is read JOBS_CHUNK bytes at a time, and of the records that do not
 * schedule or cancel only the uuids that chain them are kept.
 */
function sessionJobsIn(file, { at = '' } = {}) {
  const jobs = jobsReader();
  try { eachLineSync(file, jobs.take); } catch (_) { return null; }
  return jobs.end(at);
}

/* As sessionJobsIn(), without blocking: a Promise of its list. */
async function sessionJobsOf(file, { at = '' } = {}) {
  const jobs = jobsReader();
  try { await eachLine(file, jobs.take); } catch (_) { return null; }
  return jobs.end(at);
}

/*
 * Reads, from a program's answer to initialize `answer`, the prompts of its session that it took up as it started:
 * work_in_flight.session_cron_list, [{ id, schedule, recurring, prompt, next_fire_at }], where `schedule` is the cron
 * expression and `next_fire_at` the time its scheduler fires the prompt next (Claude Code 2.1.351 and later; durable
 * prompts and the wake-up are not among them). Returns
 * { jobs: [{ id, cron, prompt, recurring, durable: false, until }] } for such a list, empty or not, with `until` 0 for
 * an entry with no time; { jobs: null } for an answer without the field, as an older program's is; and
 * { jobs: null, odd } for a field in a form not known here, with `odd` describing what is wrong with it.
 */
function listedJobs(answer) {
  const w = answer && typeof answer === 'object' ? answer.work_in_flight : undefined;
  if (!w || typeof w !== 'object' || !Object.prototype.hasOwnProperty.call(w, 'session_cron_list')) return { jobs: null };
  const list = w.session_cron_list;
  if (!Array.isArray(list)) return { jobs: null, odd: `it is ${list === null ? 'null' : typeof list}, not a list` };
  const jobs = [];
  for (let i = 0; i < list.length; i++) {
    const j = list[i];
    const missing = !j || typeof j !== 'object' ? 'is not an object'
      : !str(j.id) ? 'has no id' : !str(j.schedule) ? 'has no schedule' : typeof j.prompt !== 'string' ? 'has no prompt'
        : typeof j.recurring !== 'boolean' ? 'does not say whether it recurs'
          : j.next_fire_at !== undefined && !(typeof j.next_fire_at === 'number' && Number.isFinite(j.next_fire_at)) ? 'gives a next_fire_at that is not a time' : '';
    if (missing) return { jobs: null, odd: `its entry ${i} ${missing}` };
    jobs.push({ id: j.id, cron: j.schedule, prompt: j.prompt, recurring: j.recurring, durable: false, until: num(j.next_fire_at) });
  }
  return { jobs };
}

/* What sessionJobsIn() keeps of a transcript's lines: take(line) for each, first to last, then end(at) for the list. */
function jobsReader() {
  const parents = new Map();
  /* The records a compaction's boundary follows, which the program does not resume at either. */
  const compacted = new Set();
  const calls = new Map();
  const events = [];
  let leaf = '';
  const take = (line) => {
    /* A session_cron_carry attachment is read whole: Claude Code's panel writes the one a copy ends with with its tasks
       before its parent, which can then lie past the bytes linkOf() looks at. */
    if (line.subarray(0, HEAD_BYTES).indexOf(CARRY_AT) >= 0) {
      let r;
      try { r = JSON.parse(line.toString('utf8')); } catch (_) { r = null; }
      if (r && r.type === 'attachment' && r.attachment && r.attachment.type === 'session_cron_carry') {
        if (r.isSidechain === true || !str(r.uuid)) return;
        parents.set(r.uuid, str(r.parentUuid));
        events.push({ at: r.uuid, carry: Array.isArray(r.attachment.tasks) ? r.attachment.tasks : [],
          ended: Array.isArray(r.attachment.ended) ? r.attachment.ended.filter((x) => typeof x === 'string' && x) : [] });
        return;
      }
    }
    const link = linkOf(line);
    if (!link) {
      if (atOffset(line, LEAF_START, 0)) {
        let r;
        try { r = JSON.parse(line.toString('utf8')); } catch (_) { r = null; }
        if (r && r.type === 'last-prompt') leaf = str(r.leafUuid);
      }
      return;
    }
    if (link.side) return;
    const id = uuidOf(line);
    if (!id) return;
    parents.set(id, link.parent);
    if (link.logical) compacted.add(link.logical);
    if (line.indexOf(CRON_CALL) < 0 && !(calls.size && line.indexOf(RESULT_KEY) >= 0)) return;
    let r;
    try { r = JSON.parse(line.toString('utf8')); } catch (_) { return; }
    if (!r || r.isSidechain === true) return;
    const content = r.message && Array.isArray(r.message.content) ? r.message.content : [];
    for (const b of content) {
      if (!b) continue;
      if (r.type === 'assistant' && b.type === 'tool_use' && (b.name === 'CronCreate' || b.name === 'CronDelete') && b.id) {
        calls.set(String(b.id), { name: b.name, input: b.input && typeof b.input === 'object' ? b.input : {}, at: id });
      } else if (r.type === 'user' && b.type === 'tool_result' && calls.has(String(b.tool_use_id))) {
        const call = calls.get(String(b.tool_use_id));
        calls.delete(String(b.tool_use_id));
        if (b.is_error) continue;
        const res = r.toolUseResult && typeof r.toolUseResult === 'object' && !Array.isArray(r.toolUseResult) ? r.toolUseResult : null;
        if (call.name === 'CronDelete') {
          const del = (res && str(res.id)) || str(call.input.id);
          if (del) events.push({ at: id, call: call.at, del });
          continue;
        }
        if (!res || !str(res.id) || res.durable === true) continue;
        events.push({ at: id, call: call.at, job: { id: res.id, cron: str(call.input.cron), prompt: str(call.input.prompt), recurring: res.recurring === true, durable: false,
          until: num(res.nextFireAt), createdAt: time(r.timestamp), maxAgeMs: typeof res.maxAgeMs === 'number' ? res.maxAgeMs : undefined } });
      }
    }
  };
  const end = (at) => {
    /* The record the program resumes at, and the branch back from it. */
    let from = at && parents.has(at) ? at : '';
    if (!from && leaf && parents.has(leaf) && !compacted.has(leaf)) {
      from = leaf;
      for (const p of parents.values()) if (p === from) { from = ''; break; }
    }
    if (!from) {
      const ids = [...parents.keys()];
      const followed = new Set(compacted);
      for (let i = ids.length - 1; i >= 0 && !from; i--) {
        if (!followed.has(ids[i])) from = ids[i];
        else if (parents.get(ids[i])) followed.add(parents.get(ids[i]));
      }
    }
    const branch = new Set();
    for (let u = from; u && !branch.has(u) && parents.has(u); u = parents.get(u)) branch.add(u);
    const found = new Map();
    const ended = new Set();
    for (const e of events) {
      if (!branch.has(e.at) || (e.call && !branch.has(e.call))) continue;
      if (e.carry) {
        for (const x of e.ended) ended.add(x);
        for (const t of e.carry) {
          if (!t || !str(t.id) || !str(t.cron) || !num(t.createdAt)) continue;
          found.set(t.id, { id: t.id, cron: t.cron, prompt: str(t.prompt), recurring: t.recurring === true, durable: false, until: 0, createdAt: num(t.createdAt),
            maxAgeMs: typeof t.maxAgeMs === 'number' ? t.maxAgeMs : undefined });
        }
      } else if (e.del) found.delete(e.del);
      else found.set(e.job.id, e.job);
    }
    for (const x of ended) found.delete(x);
    return [...found.values()];
  };
  return { take, end };
}

/* Whether the scheduler lock of project `cwd` (.claude/scheduled_tasks.lock) is held by a process that still runs with
   the lock's start time: that session delivers the project's durable prompts whose own conversation has ended. A lock
   that gives another machine's pidDomain, as Claude Code's session records do, is held on that machine, where its pid
   cannot be looked at. */
function lockHeld(cwd, { proc = '/proc', isAlive = alive } = {}) {
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(String(cwd || ''), '.claude', 'scheduled_tasks.lock'), 'utf8')); } catch (_) { return false; }
  if (!d || !Number.isInteger(d.pid) || d.pid <= 1) return false;
  if (claudeRecordElsewhere(d.pidDomain)) return true;
  if (!isAlive(d.pid)) return false;
  if (!d.procStart) return true;
  try {
    const stat = fs.readFileSync(path.join(proc, String(d.pid), 'stat'), 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] === String(d.procStart);
  } catch (_) { return process.platform !== 'linux'; }
}

/* ---------- the work of one conversation ---------- */

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
 * The mapper feeds it the conversation's tool calls, their results and its system messages, and asks it what is
 * pending. Its answers are AgentEvents (`background`, and `subagent` for a background subagent started again) and,
 * for a subagent whose task ended, { type: 'subagentEnd', toolId, title, status: 'done' | 'failed' | 'stopped',
 * summary }, which the mapper turns into a `subagent` event.
 *
 * A scheduled prompt's PendingItem also has its `id`, `prompt`, `cron`, `recurring`, `durable`, `firedAt` (when it last
 * fired, 0 for never) and `armed`: whether Claude Code will still deliver it, true while the conversation's process runs
 * and, for a durable one after that, while a session holding its project's scheduler lock runs (lockHeld()).
 */
function createWork({ now = Date.now, jobs = null, held = lockHeld } = {}) {
  const calls = new Map();
  const tasks = new Map();
  const timers = new Map();
  let order = 0;
  /* The conversation (learnt as its program starts), whether its process runs, and its detached commands and workers. */
  const session = { id: '', cwd: '' };
  let running = false;
  let left = null;
  /* Events learnt outside a message's handling (the sessions found in the transcript), for the next check(). */
  const queued = [];
  /* Whether a process of the conversation runs now by its session record, looked at most every SELF_MS: the program
     says it has started only to the first scheduled(), and a process started again later says nothing until its first
     tool call. A record of another machine sharing this home folder is of a process that runs there. */
  let self = { at: -Infinity, live: false };
  const selfRuns = () => {
    if (!session.id || !jobs || typeof jobs.home !== 'function') return false;
    if (now() - self.at < SELF_MS) return self.live;
    let live = false;
    try {
      const dir = path.join(jobs.home(), 'sessions');
      for (const n of fs.readdirSync(dir).filter((x) => /^\d+\.json$/.test(x))) {
        let d;
        try { d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { continue; }
        if (d && d.sessionId === session.id && d.kind !== 'bg' && Number.isInteger(d.pid) && (claudeRecordElsewhere(d.pidDomain) || alive(d.pid))) { live = true; break; }
      }
    } catch (_) { /* no sessions folder */ }
    self = { at: now(), live };
    return live;
  };
  const learn = (id, cwd) => {
    if (cwd && !session.cwd) session.cwd = cwd;
    if (session.id || !SESSION_ID.test(String(id || ''))) return;
    session.id = String(id);
    if (jobs && typeof jobs.tracker === 'function') {
      try { left = jobs.tracker(session.id); } catch (_) { left = null; }
      if (left) left.kick(0);
    }
    if (jobs && typeof jobs.fromTranscript === 'function') { try { queued.push(...jobs.fromTranscript(session.id)); } catch (_) { /* none read */ } }
  };

  const kindOf = (t) => {
    if (AGENT_TYPES.test(t.type)) return 'agent';
    if (!t.tool && calls.has(t.toolId)) t.tool = calls.get(t.toolId).name;
    return t.tool === 'Monitor' ? 'monitor' : t.type === 'local_bash' || !t.type ? 'shell' : t.type.replace(/^local_/, '');
  };
  const taskOf = (id) => {
    let t = tasks.get(id);
    if (!t) {
      t = { taskId: id, toolId: '', tool: '', output: '', file: '', type: '', title: '', command: '', parent: '', listed: false, background: false, started: false, ended: false,
        status: '', held: null, order: ++order };
      tasks.set(id, t);
    }
    return t;
  };
  /* A background command's or monitor's name and command from the call that started it (wholeName()). */
  const fill = (t) => {
    const call = t.toolId ? calls.get(t.toolId) : null;
    if (!call || (call.name !== 'Bash' && call.name !== 'Monitor') || kindOf(t) === 'agent') return;
    const whole = wholeName(t.title, call.input);
    if (whole) t.title = clip(whole, MAX_WHOLE);
    if (typeof call.input.command === 'string' && call.input.command.trim()) t.command = call.input.command;
  };
  /* The `background` event of task `t`, with its command when its call gave one and the file of its output once known.
     The file is kept apart from `output`, which is read for launches and workers only. */
  const taskEvent = (t, status) => {
    const ev = { type: 'background', id: t.toolId || t.taskId, kind: kindOf(t), title: t.title, status, at: now(), taskId: t.taskId };
    if (t.command) ev.command = t.command;
    if (t.file) ev.output = t.file;
    return ev;
  };
  /* Task `t` learns the file its call's output goes to; a task already said to run says so again with it. */
  const learnFile = (t, call, out) => {
    if (t.file || !call || !call.file) return;
    t.file = call.file;
    if (t.started && !t.ended && kindOf(t) !== 'agent') out.push(taskEvent(t, 'running'));
  };
  const byTool = (toolId) => [...tasks.values()].find((t) => t.toolId === toolId) || null;
  /* Whether background subagent `t` still has a command of its own running in the background. */
  const waitsOnOwn = (t) => [...tasks.values()].some((x) => x !== t && x.parent === t.taskId && !x.ended && (x.listed || x.background));
  /* A background subagent that had ended is started again: it runs until its next end. */
  const reopen = (t, out) => {
    if (!t.ended || kindOf(t) !== 'agent') return;
    t.ended = false;
    t.started = true;
    t.held = null;
    if (t.toolId) out.push({ type: 'subagent', childId: t.toolId, title: t.title || 'Subagent', status: 'running', toolId: t.toolId });
  };

  /* The event that the background task `t` runs, once it is known which tool call it came from. */
  const start = (t, out) => {
    if (t.started || t.ended) return;
    t.started = true;
    if (kindOf(t) === 'agent') return;
    fill(t);
    out.push(taskEvent(t, 'running'));
  };
  /* `exited`: the task ended with the process, which said nothing of how it ended. */
  const end = (t, status, summary, out, { force = false, exited = false } = {}) => {
    if (t.ended) return;
    const outcome = status === 'killed' ? 'stopped' : status || 'completed';
    const said = exited ? '' : status;
    /* A subagent that hands back while its own background command runs is started again once that command ends. */
    if (kindOf(t) === 'agent' && !force && outcome === 'completed' && waitsOnOwn(t)) {
      const was = !!t.held;
      if (!t.held || summary) t.held = { status, summary, freeAt: 0 };
      if (!was && t.toolId) out.push({ type: 'subagent', childId: t.toolId, title: t.title || 'Subagent', status: 'running', toolId: t.toolId, parked: true });
      return;
    }
    t.ended = true;
    t.held = null;
    t.outcome = outcome;
    t.summary = cut(summary);
    const gone = [...tasks.values()].filter((x) => x.ended);
    for (const x of gone.slice(0, Math.max(0, gone.length - MAX_ENDED))) tasks.delete(x.taskId);
    const was = t.started;
    if (!was && !t.listed) return;
    if (kindOf(t) === 'agent') {
      out.push({ type: 'subagentEnd', toolId: t.toolId || t.taskId, title: t.title, status: outcome === 'completed' ? 'done' : outcome === 'failed' ? 'failed' : 'stopped', summary: cut(summary) });
      return;
    }
    fill(t);
    if (!was) { t.started = true; out.push(taskEvent(t, 'running')); }
    out.push(withEnding(taskEvent(t, 'done'), said, summary));
  };

  /* Prompts the conversation scheduled. */
  const setTimer = (j) => {
    const prompt = str(j.prompt);
    const t = { id: str(j.id), kind: j.kind, cron: str(j.cron), prompt, label: clip(j.label || firstLine(prompt) || j.cron || 'Scheduled prompt'),
      until: Math.round(num(j.until)), offset: 0, durable: j.durable === true, expiresAt: num(j.expiresAt), firedAt: num(j.firedAt) };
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
        until: num(j.nextFireAt), durable: was ? was.durable : j.durable !== false, expiresAt: was ? was.expiresAt : 0, firedAt: was ? was.firedAt : 0 });
    }
  };

  const launches = (text, toolId, out) => {
    if (!jobs) return;
    for (const id of launchesIn(text, { known: jobs.known })) { const ev = jobs.add(id, { toolId }); if (ev) out.push(ev); }
  };
  /* The sessions a command of the conversation's stopped or removed, as own-stops.js reads its command and output: each
     looked at again now (createJobs ownStop()), so that one the CLI said it stopped ends before the turn does, not at
     the next look, which can come after the turn's end and leave the conversation with background work running for
     that while. */
  const ownStops = (command, text, out) => {
    if (!jobs || typeof jobs.ownStop !== 'function') return;
    const done = doneIn(command, text);
    const { refused } = stopsSaid(command, text);
    const ids = new Set([...done.keys(), ...stopsInCommand(command).filter((j) => !refused.includes(j))]);
    for (const id of ids) { const ev = jobs.ownStop(id, done.get(id) || ''); if (ev) out.push(ev); }
  };
  /* The workers a Bash command started, for the follower of the conversation's detached work where it goes by their
     session ids (left-running.js createTracker named()). */
  const wantsNames = () => !!left && typeof left.named === 'function' && left.needsNames === true;
  const nameWorkers = (ids) => { if (ids.length && wantsNames()) left.named(ids); };
  /* What a background command printed so far: a `claude --bg` launch's line, or a worker's session id, read until one
     is found. */
  const readTask = (t, out) => {
    if (!t.worker) { launches(readOutput(t.output), t.toolId, out); return; }
    if (t.workerNamed || !wantsNames()) return;
    const call = calls.get(t.toolId);
    const ids = workerIdsIn(call ? str(call.input.command) : '', readOutput(t.output));
    if (ids.length) { t.workerNamed = true; nameWorkers(ids); }
  };
  /* The background work the last ended() stopped: [{ id, type, description, command }]. */
  let lost = [];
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
      running = true;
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
      /* A command of the Bash or the PowerShell tool (shell-calls.js shellCommand()), whose `claude` words read the same
         in either shell. */
      const shell = !!call && shellCommand('claude', call.name, call.input) !== null;
      /* A command may have left something running outside the program, finished or not. */
      if (shell && left) left.kick();
      if (shell) nameWorkers(workerIdsIn(str(call.input.command), text));
      if (shell) ownStops(str(call.input.command), text, out);
      if (!call || isError) return out;
      const r = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};
      const input = call.input;
      /* The file a command or a monitor in the background writes its output to. */
      if ((shell || call.name === 'Monitor') && typeof r.backgroundOutputPath === 'string' && r.backgroundOutputPath.trim()) call.file = r.backgroundOutputPath.trim().slice(0, 1000);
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
      } else if (shell && /--bg\b/.test(str(input.command))) {
        /* Only a command that ran `claude --bg` starts a session of this conversation's: another command's output can
           show a launch line too (an old output printed again, another conversation's launch echoed). */
        launches(text, String(id), out);
        if (typeof r.backgroundOutputPath === 'string') call.output = r.backgroundOutputPath;
      } else if (shell && isWorkerCommand(str(input.command)) && typeof r.backgroundOutputPath === 'string' && wantsNames()) {
        /* A worker started in the background prints its stream-json lines, with its session id, into its own file. */
        call.output = r.backgroundOutputPath;
        call.worker = true;
      }
      if (typeof r.backgroundTaskId === 'string' || typeof r.taskId === 'string') {
        const t = taskOf(r.backgroundTaskId || r.taskId);
        if (!t.toolId) t.toolId = String(id);
        t.tool = t.tool || call.name;
        if (!t.output && call.output) { t.output = call.output; t.worker = call.worker === true; }
        fill(t);
        learnFile(t, call, out);
      }
      return out;
    },

    /* A system message of the program. */
    system(msg) {
      const out = [];
      const s = msg && msg.subtype;
      if (msg) running = true;
      if (!session.id && msg && msg.session_id) learn(msg.session_id, '');
      if (s === 'task_started' && typeof msg.task_id === 'string') {
        const t = taskOf(msg.task_id);
        reopen(t, out);
        t.toolId = str(msg.tool_use_id) || t.toolId;
        const call = calls.get(t.toolId);
        if (call) { t.tool = t.tool || call.name; if (!t.output && call.output) { t.output = call.output; t.worker = call.worker === true; } if (!t.file && call.file) t.file = call.file; }
        t.type = str(msg.task_type) || t.type;
        t.title = clip(msg.description) || t.title;
        fill(t);
        /* A subagent that handed back while its own command ran, started again once that command ended, works again:
           it waits on nothing, and its next notice ends it. */
        if (t.held && !t.ended && kindOf(t) === 'agent') {
          t.held = null;
          if (t.toolId) out.push({ type: 'subagent', childId: t.toolId, title: t.title || 'Subagent', status: 'running', toolId: t.toolId });
        }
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
          if (t.output) readTask(t, out);
          end(t, str(msg.status) || t.status, str(msg.summary), out);
        }
      } else if (s === 'background_tasks_changed' && Array.isArray(msg.tasks)) {
        const listed = new Set();
        for (const x of msg.tasks) {
          if (!x || typeof x.task_id !== 'string') continue;
          listed.add(x.task_id);
          const t = taskOf(x.task_id);
          if (typeof x.parent_task_id === 'string' && x.parent_task_id) t.parent = x.parent_task_id;
          if (t.ended && AGENT_TYPES.test(t.type || str(x.task_type))) reopen(t, out);
          if (t.ended) continue;
          t.type = t.type || str(x.task_type);
          t.title = t.title || clip(x.description);
          if (t.listed && !t.started) start(t, out);
          t.listed = true;
        }
        /* A subagent that handed back while its own command runs is left to its next notice. */
        for (const t of tasks.values()) if (!listed.has(t.taskId) && (t.listed || t.started) && !t.ended && !t.held) end(t, t.status, '', out);
      }
      return out;
    },

    /* How the task of tool call `toolId` ended: { outcome, summary }, `outcome` 'completed', 'failed' or 'stopped';
       null while it runs or when there is none. */
    endOf(toolId) { const t = byTool(String(toolId || '')); return t && t.ended ? { outcome: t.outcome || 'completed', summary: t.summary || '' } : null; },

    /* Whether the background subagent of tool call `toolId` has handed back its report and waits for a command of its
       own to end before it ends. */
    parked(toolId) { const t = byTool(String(toolId || '')); return !!t && !t.ended && !!t.held; },

    /* Whether tool call `toolId` runs as a background task. */
    isBackground(toolId) { const t = byTool(String(toolId || '')); return !!t && (t.background || t.listed) && !t.ended; },

    /*
     * What stopping item `id` stops (stop.js): a task of the program's own in the background, named by the id of its
     * `background` event (its call's id, or its task's id) or, for a subagent, by its call's id, as { kind: 'task',
     * taskId, type } with `type` 'shell', 'monitor' or 'agent'; a `claude --bg` session, named by its job id, as
     * { kind: 'session', jobId }; a detached command or a worker, named by the id of its `background` event, as
     * left-running.js stoppable() gives it ({ kind: 'detached' | 'worker', pid, start, … }), with done() to call once it
     * is stopped; null for one that has ended, a command that runs in the foreground of a turn, or one that the
     * conversation does not have. A subagent in the foreground of a turn is a task too, which the program stops with
     * stop_task as it stops one in the background (2.1.346).
     */
    stoppable(id) {
      const key = String(id || '');
      if (!key) return null;
      const t = tasks.get(key) || byTool(key);
      if (t && !t.ended && t.taskId && (t.background || t.listed || kindOf(t) === 'agent')) return { kind: 'task', taskId: t.taskId, type: kindOf(t) };
      if (jobs && typeof jobs.isRunning === 'function' && jobs.isRunning(key)) return { kind: 'session', jobId: key };
      const p = left ? left.stoppable(key) : null;
      if (p) return { ...p, done: () => left.stopped(key) };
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
      else if (best) { best[1].firedAt = at; untilOf(best[1], Math.max(at, best[1].until)); }
    },

    /* The program has started: `list` is durableJobs()'s, the durable prompts it took up again from its project's file,
       and it names the conversation, whose detached commands, workers and earlier `claude --bg` sessions are followed
       from then on. */
    scheduled(list) {
      running = true;
      if (list && list.session) learn(list.session.id, list.session.cwd);
      for (const j of Array.isArray(list) ? list : []) {
        if (timers.has(j.id)) continue;
        const at = now();
        const next = nextCron(j.cron, at);
        if (!next) continue;
        const expiresAt = j.recurring && j.maxAgeMs ? (j.createdAt || at) + j.maxAgeMs : 0;
        if (expiresAt && expiresAt <= at) continue;
        setTimer({ id: j.id, kind: j.recurring ? 'loop' : 'timer', cron: j.cron, prompt: j.prompt, until: next, durable: true, expiresAt, firedAt: j.firedAt });
      }
    },

    /* The program resumed the session. `list` is what sessionJobsIn() read from the transcript: the prompts of its
       session that the program takes up again. One pending from before that the list lacks is dropped, because the
       branch the program goes on with does not schedule it. A one-shot prompt of the list is due at the first match of
       its cron expression after it was scheduled, and is gone once that time has passed; a recurring one ends
       `maxAgeMs` after it was scheduled (30 days when its result gave none or 0). A prompt of the list that is already
       pending is left as it was. A null list (no transcript read) changes nothing. */
    resumed(list) {
      if (!Array.isArray(list)) return;
      const at = now();
      const kept = new Set();
      for (const j of list) {
        if (!j || !str(j.id) || !str(j.cron)) continue;
        const created = num(j.createdAt) || at;
        const expiresAt = j.recurring ? created + (num(j.maxAgeMs) || 30 * 86400000) : 0;
        if (expiresAt && expiresAt <= at) continue;
        const due = j.recurring ? 0 : nextCron(j.cron, created);
        if (!j.recurring && !(due > at)) continue;
        kept.add(j.id);
        if (timers.has(j.id)) continue;
        setTimer({ id: j.id, kind: j.recurring ? 'loop' : 'timer', cron: j.cron, prompt: j.prompt, until: j.recurring ? num(j.until) || nextCron(j.cron, at) : due, durable: false, expiresAt });
      }
      for (const [k, t] of timers) if (!t.durable && t.kind !== 'wakeUp' && !kept.has(k)) timers.delete(k);
    },

    /* The program started and listed, in listedJobs()'s `jobs`, the prompts it took up for its session; each is due
       when the program says it fires next. One pending from before that the list does not name is dropped. One the
       list names keeps the end time and last firing time already known for it, which the list does not give. Durable
       prompts and the wake-up are left as they are. A null list changes nothing. */
    listed(list) {
      if (!Array.isArray(list)) return;
      const at = now();
      const kept = new Set();
      for (const j of list) {
        if (!j || !str(j.id) || !str(j.cron)) continue;
        const was = timers.get(j.id);
        if (was && was.durable) continue;
        kept.add(j.id);
        setTimer({ id: j.id, kind: j.recurring ? 'loop' : 'timer', cron: j.cron, prompt: j.prompt, until: num(j.until) || nextCron(j.cron, at), durable: false,
          expiresAt: was ? was.expiresAt : 0, firedAt: was ? was.firedAt : 0 });
      }
      for (const [k, t] of timers) if (!t.durable && t.kind !== 'wakeUp' && !kept.has(k)) timers.delete(k);
    },

    /* The process has exited: its tasks and its wake-up are gone. What runs outside it, its detached commands and
       workers, goes on. The background commands, monitors and subagents that were still running are kept for
       stopped(). The prompts it scheduled with CronCreate stay, durable or not. Those of its session only are not
       delivered until a program resumes the session; that program takes them up again from the transcript
       (sessionJobsIn(); Claude Code 2.1.352 lists them as it starts and runs them). It does not deliver the wake-up. */
    ended() {
      const out = [];
      running = false;
      const gone = [];
      for (const t of [...tasks.values()].sort((a, b) => a.order - b.order)) {
        if (t.ended) continue;
        if (t.started || t.listed) {
          const k = kindOf(t);
          gone.push({ id: t.taskId, type: k === 'agent' ? 'subagent' : k === 'monitor' ? 'monitor' : 'command', description: t.title, command: t.command });
        }
        end(t, 'stopped', '', out, { force: true, exited: true });
      }
      lost = gone;
      for (const [k, t] of timers) if (t.kind === 'wakeUp') timers.delete(k);
      return out;
    },

    /* The background commands, monitors and subagents that were still running when the process last exited, oldest
       first: [{ id (the task's id), type ('command', 'monitor' or 'subagent'), description, command }]. They ended with
       the process; another process that takes the conversation up does not have them (notices.js recordStopped()). */
    stopped: () => lost.map((w) => ({ ...w })),

    /* The `claude --bg` sessions' changes, launches written to the output of a background command since, a subagent
       left waiting on its own command after that command ended without the subagent being started again, and the
       detached commands and workers that started or ended. */
    check() {
      const out = queued.splice(0);
      for (const t of tasks.values()) if (!t.ended && t.output) readTask(t, out);
      for (const t of tasks.values()) {
        if (!t.held || t.ended) continue;
        if (waitsOnOwn(t)) { t.held.freeAt = 0; continue; }
        if (!t.held.freeAt) t.held.freeAt = now();
        else if (now() - t.held.freeAt > HOLD_MS) end(t, t.held.status, t.held.summary, out, { force: true });
      }
      if (jobs) out.push(...jobs.check());
      if (left) out.push(...left.check());
      return out;
    },

    /* Whether check() can still learn something. */
    watching() {
      if (queued.length || (jobs && jobs.watching()) || (left && left.watching())) return true;
      return [...tasks.values()].some((t) => !t.ended && (!!t.output || !!t.held));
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
      if (left) items.push(...left.pending());
      if (jobs) for (const j of jobs.running()) items.push({ kind: 'subagent', label: j.title });
      const due = [];
      let lock = null;
      for (const [k, t] of timers) {
        /* A one-shot prompt that is not durable is never delivered if its time came while no program ran: the program
           that resumes the session leaves it out (resumed()). */
        const missed = !running && !t.durable && t.kind === 'timer' && t.until && t.until <= at;
        if (missed || (t.expiresAt && t.expiresAt <= at) || (t.kind !== 'loop' && t.until && t.until + STALE_MS < at)) { timers.delete(k); continue; }
        const until = untilOf(t, at);
        const item = until ? { kind: t.kind, until, label: t.label } : { kind: t.kind, label: t.label };
        if (t.kind !== 'wakeUp') {
          if (lock === null && !running && t.durable) lock = selfRuns() || held(session.cwd);
          Object.assign(item, { id: t.id, prompt: t.prompt, cron: t.cron, recurring: t.kind === 'loop', durable: t.durable, firedAt: t.firedAt,
            armed: running || (t.durable && lock === true) });
        }
        due.push(item);
      }
      due.sort((a, b) => (a.until || Infinity) - (b.until || Infinity));
      return items.concat(due);
    },
  };
}

/* What a call's row shows of the job a CronCreate call scheduled, from the program's account of the call `meta`
   (toolUseResult): { nextRun }, the time its scheduler runs it next, as the Claude Code panel reads it for the line under
   the row (media/claude-call-says.js); null for another tool, an error, or an account with no such time. */
function nextRunOf(tool, meta, isError) {
  if (tool !== 'CronCreate' || isError || !meta || typeof meta !== 'object') return null;
  const at = meta.nextFireAt;
  return typeof at === 'number' && Number.isFinite(at) && at > 0 ? { nextRun: at } : null;
}

module.exports = { createWork, createJobs, launchesIn, launchesAround, durableJobs, sessionJobsIn, sessionJobsOf, listedJobs, lockHeld, parseCron, nextCron, prevCron, costOf, wholeName, workerIdsIn, transcriptIn, withEnding, nextRunOf, EARLY_MS, STALE_MS,
  DEAD_AFTER_MS, ENDED_STATES, TASK_OUTCOMES, TASK_TOOLS, MAX_LABEL };
