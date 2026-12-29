// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code work a Codex conversation started (src/engines/codex/background.js): the `claude -p` workers and the
 * `claude --bg` sessions, read from Claude Code's own records.
 *
 * Claude Code keeps a record of each of its running processes in <Claude Code folder>/sessions/<pid>.json, the list
 * `claude agents` shows. A record counts only while the process holding its pid started at the time the record gives
 * (procStart, in clock ticks after boot, as /proc's stat file has it), since pids are reused.
 *
 *   worker   a `claude -p`: a record whose entrypoint starts with `sdk-`, whose kind is not 'bg', and whose status is
 *            not 'idle' (an idle one waits for input). It inherited the CODEX_THREAD_ID of the command that ran it, which
 *            names the conversation.
 *   session  a `claude --bg` session: a record of kind 'bg' with its job id (8 hex digits), busy while its status is
 *            'busy' (a turn) or 'shell' (a command). It runs in a process Claude Code's daemon started beforehand, so it
 *            inherits nothing from the command that launched it; the launch is read instead from the output of that
 *            command in the conversation's rollout (launches()). Its state is <Claude Code folder>/jobs/<id>/state.json.
 *
 * A session the conversation started is told to it when it finishes, fails, is stopped, dies (its record says it runs
 * and no process has been behind it for DEAD_AFTER_MS) or stops to wait for an answer (signature()); one the
 * conversation stopped or removed itself is not, unless it failed (ownStopsIn()). noticeText() is the notice's text.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const os = require('os');
const { commandOf, callOf, mayBeCall, SCRIPT_TOOL } = require('./detached-owner');
const ownStops = require('../claude/own-stops');

const JOB_ID = /^[0-9a-f]{8}$/;
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME_MAX = 200;
/* The `claude --bg` CLI's own words, at the start of a line: `backgrounded · <id>`, then hints naming the id again. */
const ID_AFTER = /^[ \t]*backgrounded · (?:\x1b\[[0-9;]*m)*([0-9a-f]{8})(?![0-9a-f])/gm;
const HINTS = ['open in this terminal', 'show recent output', 'stop this session'];
const ID_IN_HINT = new RegExp('^(?:\\x1b\\[[0-9;]*m)*[ \\t]*claude (?:attach|logs|stop) ([0-9a-f]{8})[ \\t]+(?:'
  + HINTS.join('|') + ')', 'gm');
const BG_CMD = /\bclaude\b[^\n|;&]*?\s--bg(?=[\s"'`=]|$)/;
/* The first read of a rollout for launches covers this many bytes of its end; later reads, only what was appended. */
const LAUNCH_TAIL = 8 << 20;
/* Per rollout: the claude --bg calls remembered until their output is read, the job ids kept, and the exec sessions
   whose later output is read too (and, as many, the script cells). */
const MAX_CALLS = 500;
const MAX_JOBS = 20;
const MAX_SESSIONS = 200;
/* What exec_command answers when its command is still running after yield_time_ms. Later write_stdin calls on that
   session id read the rest of its output. */
const STILL_RUNNING = /Process running with session ID (\d+)/g;
/* What the `exec` tool answers when its script is still running after its yield time: later wait calls on that cell id
   read the rest of its output. A script that polls a command still running names its session id in a write_stdin
   call. */
const SCRIPT_RUNNING = /Script running with cell ID (\d+)/g;
/* The same words, tested once. */
const STILL_RUNNING_ANY = /Process running with session ID \d+/;
const SCRIPT_RUNNING_ANY = /Script running with cell ID \d+/;
const SESSION_IN_SCRIPT = /\bsession_id["']?\s*:\s*["']?(\d+)/g;
/* How long a record may say "working" or "blocked" with no process behind it before the session counts as dead: the
   daemon writes the record and its process record separately. */
const DEAD_AFTER_MS = 2 * 60000;
/* A session found for the first time is told only if the change its record shows happened after the last look, give
   or take this much. */
const SEEN_SLACK_MS = 60000;
const ENDED = new Set(['done', 'failed', 'stopped']);
/* Longer fields are cut: the notice goes into the conversation's context. */
const NOTICE_TEXT = 300;
/* The end of a rollout searched for the command that stopped a session. */
const STOP_BYTES = 2 << 20;
/* `claude stop` waits up to 10 seconds for the daemon to confirm. */
const STOP_MS = 30000;
const ANSWER_MAX = 4096;

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
const str = (v) => (typeof v === 'string' ? v : '');
/* A record's time: Claude Code writes an ISO string; a number is taken as milliseconds since the epoch. */
const time = (v) => { const t = typeof v === 'string' ? Date.parse(v) : typeof v === 'number' ? v : NaN; return isFinite(t) && t > 0 ? t : 0; };
const clip = (s, n = NOTICE_TEXT) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 3) + '...' : t; };

/* The Claude Code folder of `env`: CLAUDE_CONFIG_DIR, else ~/.claude. */
const claudeHomeOf = (env = process.env) => (env && env.CLAUDE_CONFIG_DIR) || path.join((env && env.HOME) || os.homedir(), '.claude');

/*
 * The records in `dir` (<Claude Code folder>/sessions) of processes alive in `all` (pid -> { start }, a reading of
 * /proc), each { pid, kind, status, entrypoint, jobId, name, sessionId, startedAt }.
 */
function readRecords(dir, all) {
  const out = [];
  if (!dir || !all || !all.size) return out;
  let names;
  try { names = fs.readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return out; }
  for (const n of names) {
    const d = readJson(path.join(dir, n));
    if (!d || !Number.isInteger(d.pid)) continue;
    const p = all.get(d.pid);
    if (!p || p.state === 'Z' || p.state === 'X' || (typeof d.procStart === 'string' && d.procStart && String(p.start) !== d.procStart)) continue;
    out.push({ pid: d.pid, kind: str(d.kind), status: str(d.status), entrypoint: str(d.entrypoint), jobId: str(d.jobId),
      name: str(d.name).slice(0, NAME_MAX), sessionId: THREAD_ID.test(str(d.sessionId)) ? d.sessionId : '', startedAt: +d.startedAt > 0 ? +d.startedAt : 0 });
  }
  return out;
}

/* A `claude -p` worker's record names an entrypoint starting sdk-; an idle one is waiting for input. */
const isWorker = (d) => /^sdk-/.test(d.entrypoint || '') && d.kind !== 'bg' && d.status !== 'idle';
/* A `claude --bg` session with a turn or a command running. */
const isBusyBg = (d) => d.kind === 'bg' && (d.status === 'busy' || d.status === 'shell') && JOB_ID.test(d.jobId);
/* The job ids of the `claude --bg` sessions whose process is alive, busy or not. */
const liveJobs = (records) => [...new Set(records.filter((d) => d.kind === 'bg' && JOB_ID.test(d.jobId)).map((d) => d.jobId))];

/* The parts of a tool output as a rollout stores it: a string, a list of parts, or { content } with either. */
function outputParts(o) {
  if (typeof o === 'string') return [o];
  const c = Array.isArray(o) ? o : o && o.content;
  if (typeof c === 'string') return [c];
  return Array.isArray(c) ? c.map((x) => (x && typeof x.text === 'string' ? x.text : '')) : [];
}

/*
 * What a tool output says, as { text, sessions, cells }. The output of a script (the `exec` tool's) is a list of the
 * parts it printed, and a part that is a command tool's answer printed whole ({ output, session_id, exit_code, … }, as
 * JSON) stands for that answer's output, on lines of its own. `sessions` are the session ids of commands still running
 * (exec_command's words, or the session id in such an answer), and `cells` the cell ids of scripts still running.
 */
function answerOf(o) {
  const sessions = [];
  const texts = [];
  for (const part of outputParts(o)) {
    let a = null;
    if (part.charCodeAt(0) === 0x7b) { try { a = JSON.parse(part); } catch (_) { /* printed text */ } }
    if (a && typeof a === 'object' && !Array.isArray(a) && (typeof a.output === 'string' || Number.isInteger(a.session_id))) {
      if (Number.isInteger(a.session_id)) sessions.push(String(a.session_id));
      texts.push(`\n${typeof a.output === 'string' ? a.output : ''}\n`);
    } else texts.push(part);
  }
  const text = texts.join('');
  for (const m of text.matchAll(STILL_RUNNING)) sessions.push(m[1]);
  return { text, sessions, cells: [...text.matchAll(SCRIPT_RUNNING)].map((m) => m[1]) };
}

/* The command line a function_call runs, or the script a custom_tool_call of the `exec` tool runs, or ''. */
const callText = (p) => (p.type === 'function_call' ? commandOf(p.arguments)
  : p.type === 'custom_tool_call' && p.name === SCRIPT_TOOL && typeof p.input === 'string' ? p.input : '');

/* Adds `v` to `set`, dropping the oldest past `max`. */
const keep = (set, v, max) => { set.add(v); while (set.size > max) set.delete(set.values().next().value); };

/*
 * The job ids of the `claude --bg` sessions the commands in a rollout launched, read on from where the last call left
 * off (`cache`, by file). A launch counts only in the output of a command that ran `claude … --bg`, or of a script that
 * ran one: a command that printed an older launch back, a grep of a log say, leaves the very same line. When such a
 * command is still running as exec_command answers, a launch in its later write_stdin output counts as well, and when
 * such a script is still running as the `exec` tool answers, a launch in its later wait output. The CommandExecution
 * item a rollout records when a command ends holds the command and its output both, and a launch in that output counts.
 */
function launches(file, cache) {
  let st;
  try { st = fs.statSync(file); } catch (_) { cache.delete(file); return new Set(); }
  let c = cache.get(file);
  if (!c || st.size < c.pos) {
    c = { pos: Math.max(0, st.size - LAUNCH_TAIL), calls: new Set(), sessions: new Set(), cells: new Set(), jobs: new Set(), mid: st.size > LAUNCH_TAIL };
    cache.set(file, c);
  }
  if (st.size - c.pos > LAUNCH_TAIL) { c.pos = st.size - LAUNCH_TAIL; c.mid = true; }
  if (st.size <= c.pos) return c.jobs;
  let buf;
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    buf = Buffer.alloc(st.size - c.pos);
    fs.readSync(fd, buf, 0, buf.length, c.pos);
  } catch (_) { return c.jobs; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) { /* closed */ } } }
  let from = 0;
  if (c.mid) { from = buf.indexOf(0x0a) + 1; c.mid = false; if (from === 0) return c.jobs; }
  const end = buf.lastIndexOf(0x0a);
  if (end < from) return c.jobs;
  c.pos += end + 1;
  for (const line of buf.toString('utf8', from, end).split('\n')) {
    const isCall = line.includes('"function_call"') || line.includes('"custom_tool_call"');
    const call = isCall && line.includes('--bg');
    const poll = isCall && ((c.sessions.size > 0 && line.includes('write_stdin')) || (c.cells.size > 0 && line.includes('cell_id')));
    const out = !isCall && line.includes('_call_output"') && (line.includes('backgrounded') || line.includes('claude attach')
      || line.includes('claude logs') || line.includes('claude stop') || line.includes('Process running with session ID')
      || line.includes('session_id') || line.includes('Script running with cell ID'));
    const ran = !isCall && !out && line.includes('"CommandExecution"') && line.includes('--bg');
    if (!call && !poll && !out && !ran) continue;
    let row;
    try { row = JSON.parse(line); } catch (_) { continue; }
    const p = row && row.payload;
    if (ran) {
      /* A command that ended, with its own output. */
      const k = callOf(row);
      const said = k && BG_CMD.test(k.text) ? p.item.aggregated_output : '';
      if (typeof said !== 'string' || !said) continue;
      for (const re of [ID_AFTER, ID_IN_HINT]) {
        re.lastIndex = 0;
        for (const m of said.matchAll(re)) keep(c.jobs, m[1], MAX_JOBS);
      }
      continue;
    }
    if (!p || !p.call_id) continue;
    if (isCall && (p.type === 'function_call' || p.type === 'custom_tool_call')) {
      if (call && BG_CMD.test(callText(p))) { keep(c.calls, p.call_id, MAX_CALLS); continue; }
      if (!poll) continue;
      let a = null;
      if (p.type === 'function_call' && (p.name === 'write_stdin' || p.name === 'wait')) {
        try { a = JSON.parse(p.arguments); } catch (_) { /* not ours */ }
      }
      const polled = p.type === 'custom_tool_call'
        ? callText(p).includes('write_stdin') && [...callText(p).matchAll(SESSION_IN_SCRIPT)].some((m) => c.sessions.has(m[1]))
        : !!a && (p.name === 'write_stdin' ? c.sessions.has(String(a.session_id)) : c.cells.has(String(a.cell_id)));
      if (polled) keep(c.calls, p.call_id, MAX_CALLS);
    } else if (out && (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') && c.calls.has(p.call_id)) {
      const { text, sessions, cells } = answerOf(p.output);
      for (const s of sessions) keep(c.sessions, s, MAX_SESSIONS);
      for (const s of cells) keep(c.cells, s, MAX_SESSIONS);
      for (const re of [ID_AFTER, ID_IN_HINT]) {
        re.lastIndex = 0;
        for (const m of text.matchAll(re)) keep(c.jobs, m[1], MAX_JOBS);
      }
    }
  }
  return c.jobs;
}

/* The job ids under <Claude Code folder>/jobs, or []. */
function jobIds(jobsDir) {
  try { return fs.readdirSync(jobsDir).filter((n) => JOB_ID.test(n)); } catch (_) { return []; }
}

/* A session's state.json, read again only when the file has changed (`cache`, by file), as { state, name, detail,
   needs, result, updatedAt, endedAt, startedAt }, or null. */
function jobState(jobsDir, id, cache) {
  const file = path.join(jobsDir, id, 'state.json');
  let st;
  try { st = fs.statSync(file); } catch (_) { cache.delete(file); return null; }
  const was = cache.get(file);
  if (was && was.mtimeMs === st.mtimeMs && was.size === st.size) return was.entry;
  const d = readJson(file);
  if (!d || typeof d !== 'object') return was ? was.entry : null;
  const result = d.output && typeof d.output === 'object' ? d.output.result : d.output;
  const entry = { state: str(d.state), name: str(d.name), detail: str(d.detail), needs: str(d.needs), result: str(result),
    updatedAt: time(d.updatedAt), endedAt: time(d.lastTerminalAt) || time(d.firstTerminalAt), startedAt: time(d.createdAt) };
  cache.set(file, { mtimeMs: st.mtimeMs, size: st.size, entry });
  return entry;
}

/* A key for what to tell of a session, '' for nothing: an end, waiting for an answer while its process is alive, or a
   record that says it runs with no process behind it for DEAD_AFTER_MS. */
function signature(e, live, now) {
  if (ENDED.has(e.state)) return `${e.state}@${e.endedAt}`;
  if (live) return e.state === 'blocked' ? `blocked@${e.needs}` : '';
  return now - (e.updatedAt || 0) > DEAD_AFTER_MS ? `died@${e.startedAt}` : '';
}

/*
 * When the change signature() names happened, as early as it may have: an end at the record's `endedAt`; a wait for an
 * answer, or a process gone, which the record does not date, at `since`, the last look that saw the session in another
 * state, or for a session not seen before at its start. 0 when not known.
 */
function changedAt(e, { first = false, since = 0 } = {}) {
  if (ENDED.has(e.state) && e.endedAt > 0) return e.endedAt;
  return first ? e.startedAt || 0 : since || 0;
}

/*
 * The sessions the conversation's commands, in `lines` from the end of its rollout, stopped or removed, as a Set of
 * job ids, read as src/engines/claude/own-stops.js reads a Claude Code conversation's calls. The CLI's `stopped <id>` or
 * `removed <id>` line in the output of a command that names `stop` or `rm` counts wherever it is: the answer to its
 * call, the CommandExecution item a rollout records as the command ends, or a script's output. A command that names a
 * session counts once its output settles it (an answer that is not that the command still runs, or such an item): unless
 * that output has text but not the line for it; and, while no output has settled it, from when the command was called.
 * The latest output to settle it decides.
 */
function ownStopsIn(lines) {
  /* The calls whose answer is still to come, by call id; the sessions the CLI's line names; the latest settled word on
     each session a command named; and those named by a command no output has settled. */
  const calls = new Map();
  const confirmed = new Set();
  const word = new Map();
  const open = new Set();
  const settle = (command, text) => {
    const { stopped, refused } = ownStops.stopsSaid(command, text);
    for (const j of stopped) confirmed.add(j);
    for (const j of ownStops.stopsInCommand(command)) { word.set(j, !refused.includes(j)); open.delete(j); }
  };
  const unsettled = (command, text) => {
    for (const j of ownStops.stopsInOutput(command, text)) confirmed.add(j);
    for (const j of ownStops.stopsInCommand(command)) open.add(j);
  };
  for (const line of lines || []) {
    const isOut = line.includes('_call_output"');
    if (isOut ? !calls.size : !mayBeCall(line) || !/\b(?:stop|rm)\b/.test(line)) continue;
    let row;
    try { row = JSON.parse(line); } catch (_) { continue; }
    const p = row && row.payload;
    if (!p || typeof p !== 'object') continue;
    if (isOut) {
      if ((p.type !== 'function_call_output' && p.type !== 'custom_tool_call_output') || !calls.has(p.call_id)) continue;
      const command = calls.get(p.call_id);
      calls.delete(p.call_id);
      const { text } = answerOf(p.output);
      if (STILL_RUNNING_ANY.test(text) || SCRIPT_RUNNING_ANY.test(text)) unsettled(command, text);
      else settle(command, text);
      continue;
    }
    const k = callOf(row);
    if (!k || !ownStops.mayStop(k.text)) continue;
    if (p.type === 'function_call' || p.type === 'custom_tool_call') { if (p.call_id) calls.set(p.call_id, k.text); continue; }
    /* A command that ended, with its own output. */
    settle(k.text, p.item && typeof p.item.aggregated_output === 'string' ? p.item.aggregated_output : '');
  }
  for (const command of calls.values()) unsettled(command, '');
  const own = new Set([...confirmed, ...open]);
  for (const [j, yes] of word) if (yes) own.add(j);
  return own;
}

/* The lines of the last STOP_BYTES of `file`, from a line's start, or []. */
function tailLines(file, limit = STOP_BYTES) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const from = Math.max(0, size - limit);
    const buf = Buffer.alloc(size - from);
    fs.readSync(fd, buf, 0, buf.length, from);
    const text = buf.toString('utf8');
    return (from ? text.slice(text.indexOf('\n') + 1) : text).split('\n');
  } catch (_) { return []; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) { /* closed */ } } }
}

const pad = (n) => String(n).padStart(2, '0');
const when = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
};

function line(e) {
  const at = e.endedAt > 0 ? ` at ${when(e.endedAt)}` : '';
  const what = e.kind === 'done' ? `finished${at}${e.result ? '. Its result: ' + clip(e.result) : ''}`
    : e.kind === 'failed' ? `failed${at}${e.detail ? ': ' + clip(e.detail) : ''}`
      : e.kind === 'stopped' ? `was stopped${at}`
        : e.kind === 'blocked' ? `is waiting for an answer${e.needs ? ': ' + clip(e.needs) : ''}`
          : 'stopped running before it finished: its process is gone';
  return `- ${e.name ? `"${clip(e.name, 80)}" ` : ''}(${e.job}) ${what}`;
}

/* The notice for `ends`, [{ job, kind, name, detail, needs, result, endedAt, goneAt }], after `head`, the words that
   say who sent it: a notice reaches the model as a user message. */
function noticeText(ends, head) {
  const one = ends.length === 1;
  const lines = ends.slice().sort((a, b) => (a.goneAt - b.goneAt) || String(a.job).localeCompare(String(b.job))).map(line);
  return `${head} news of ${one ? 'a `claude --bg` session' : '`claude --bg` sessions'} `
    + `this conversation started.\n${lines.join('\n')}\n\`claude logs <id>\` shows a session's output, and \`claude attach <id>\` `
    + 'answers one that is waiting.';
}

/* True for a path that names Claude Code's program: `claude`, or a version under the native installer's
   claude/versions folder. */
const isClaude = (file) => !!file && (/^claude(\.exe)?$/i.test(path.basename(file))
  || (path.basename(path.dirname(file)) === 'versions' && path.basename(path.dirname(path.dirname(file))) === 'claude'));

/* Runs a program without a shell and with no input, resolving to { code, stdout, stderr }; code is null when it could
   not start or was stopped at the time limit. */
function runFile(file, args, { timeoutMs = STOP_MS } = {}) {
  return new Promise((resolve) => {
    let out = '', err = '', done = false, child;
    const finish = (code, why) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, stdout: out, stderr: err || why || '' });
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) { /* gone */ }
      finish(null, `no answer within ${timeoutMs / 1000} s`);
    }, timeoutMs);
    try {
      child = cp.spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'], cwd: os.homedir(), windowsHide: true });
    } catch (e) { finish(null, (e && e.message) || String(e)); return; }
    child.stdout.on('data', (b) => { if (out.length < ANSWER_MAX) out += b; });
    child.stderr.on('data', (b) => { if (err.length < ANSWER_MAX) err += b; });
    child.on('error', (e) => finish(null, (e && e.message) || String(e)));
    child.on('close', (code) => finish(code));
  });
}

/* True for a zero exit whose output is the one line `stopped <job>` or `removed <job>`. */
function stopConfirmed(r, job) {
  if (!r || r.code !== 0) return false;
  const m = /^(?:stopped|removed) ([0-9a-f]{8})$/.exec(String(r.stdout || '').trim());
  return !!m && m[1] === job;
}

module.exports = { claudeHomeOf, readRecords, isWorker, isBusyBg, liveJobs, launches, jobIds, jobState, signature, changedAt, ownStopsIn, tailLines, noticeText,
  isClaude, runFile, stopConfirmed, JOB_ID, DEAD_AFTER_MS, SEEN_SLACK_MS, ENDED, LAUNCH_TAIL, STOP_MS };
