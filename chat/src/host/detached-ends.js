// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tells an OpenCode conversation, with a turn of its own, that a command it left running detached is no longer
 * running: one started with `nohup … &` or `setsid …` that left OpenCode's process tree and still carried the
 * conversation's OPENCODE_SESSION_ID (detached.js). OpenCode wakes a conversation when a command it moved to the
 * background ends, but not for these. Only on Linux, the one system where detached.js lists them.
 *
 * It reads no /proc of its own. saw(id, list) takes each list of the conversation's detached commands that the window
 * already reads for its agent map (chat/index.js detachedOf(): when a turn starts or ends, when the map opens, and every
 * detached.js RECHECK_MS while the conversation has any), and a command an earlier list had is gone once a later one
 * lacks it and /proc/<pid>/stat says so too: no such process, a zombie, or a process that started at another time,
 * which the system gave the same pid to. A list that missed a command for another reason (a reading that failed)
 * finds it still there and is no news.
 *
 * Only what ends while a chat page of this window shows the conversation is news: the first list after its gate opens
 * (idle-turns.js) only says what runs, so that opening a conversation never starts a turn, and what ends while no page
 * shows it is never told. A command is the conversation's only when one of its own shell calls (`bash` or `shell`
 * toolCall events, in the history its page opened with and since) named the command's program, from RAN_BEFORE_MS
 * before the command started up to RAN_SLACK_MS after; never when a word after the program starts with `__`. Tools and
 * builds start helpers of their own that carry the conversation's id though no call asked for them, and the Claude
 * Code and Codex engines leave those out the same way (src/engines/claude/left-running.js namedBy,
 * src/engines/codex/detached-owner.js).
 *
 * Ends that come close together are told in one notice: it waits until BATCH_QUIET_MS have passed since the latest, or
 * BATCH_MAX_MS since the first, and then for the conversation's gate, idle and settled. The notice begins with
 * tower-turns.js NOTICE_HEAD and ends with Agent Tower's end line (chat/src/notices.js withEnd); the mapper marks it
 * synthetic, and the chat page draws it folded as Agent Tower's. A command this extension did not start has no exit
 * code it can know. Nothing is told, or kept to be told, while enabled() is false: the token mode, or
 * agentTower.chat.opencode.detachedEndNotices in Custom. What waits when the page closes is not told.
 */
const path = require('path');
const { statOf, bootTime } = require('./detached');
const { NOTICE_HEAD } = require('../opencode/tower-turns');
const { withEnd } = require('../notices');

const BATCH_QUIET_MS = 15000;
const BATCH_MAX_MS = 60000;
const RAN_BEFORE_MS = 30 * 60e3;
const RAN_SLACK_MS = 5000;
/* The start time the scan computed and the one read again come from the same tick count; the slack covers rounding. */
const START_SLACK_MS = 1000;
const NOTICE_COMMAND = 200;
const MAX_TOLD = 20;
const SHELL_TOOLS = new Set(['bash', 'shell']);
/* Launchers and interpreters: the program they run is the word after them. */
const LAUNCHERS = new Set(['bash', 'sh', 'dash', 'zsh', 'ksh', 'timeout', 'nohup', 'setsid', 'env', 'nice', 'stdbuf',
  'python', 'python3', 'node', 'perl', 'ruby']);

/* The names of the program a command line runs, past its launchers and their flags; [] for a bare launcher. */
function namesOf(cmd) {
  const words = String(cmd || '').split(/\s+/).filter((w) => w && !w.startsWith('-') && !/^\d+[smhd]?$/.test(w));
  const names = [];
  for (const w of words.slice(0, 4)) {
    const base = path.basename(w);
    if (base.length > 1) names.push(base);
    if (!LAUNCHERS.has(base)) break;
  }
  return names.filter((n) => !LAUNCHERS.has(n));
}

/* A helper mode of a tool: a word after the program that starts with `__`. */
const helper = (cmd) => String(cmd || '').split(/\s+/).filter(Boolean).slice(1).some((w) => w.startsWith('__'));

/* The shell calls among `events`: [{ text, at }], `at` 0 when the event gives no time. */
function shellCalls(events) {
  const out = [];
  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev || ev.type !== 'toolCall' || !SHELL_TOOLS.has(String(ev.name || '').toLowerCase())) continue;
    const c = ev.input && ev.input.command;
    const text = Array.isArray(c) ? c.filter((w) => typeof w === 'string').join(' ') : typeof c === 'string' ? c : '';
    if (text) out.push({ text, at: Number(ev.at) || 0 });
  }
  return out;
}

/* Whether one of `calls` named the program `entry` ({ command, startedAt }) runs, close enough before its start. A
   bare launcher counts as named. */
function namedBy(entry, calls) {
  if (helper(entry.command)) return false;
  const own = namesOf(entry.command);
  if (!own.length) return true;
  const start = Number(entry.startedAt) || 0;
  for (const c of calls) {
    if (start > 0 && c.at > 0 && (c.at > start + RAN_SLACK_MS || c.at < start - RAN_BEFORE_MS)) continue;
    if (own.some((n) => c.text.includes(n))) return true;
  }
  return false;
}

/* Whether process `pid`, which started at `startedAt` (epoch ms), is gone from `proc`. */
function goneFrom(proc, pid, startedAt, ticks = 100) {
  const s = statOf(proc, String(pid));
  if (!s || s.state === 'Z') return true;
  const boot = bootTime(proc);
  if (!boot || !(startedAt > 0)) return false;
  return Math.abs(Math.round((boot + s.start / ticks) * 1000) - startedAt) > START_SLACK_MS;
}

const pad = (n) => String(n).padStart(2, '0');
const when = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
};
const span = (ms) => {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'under a minute';
  if (m < 90) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};

/* The notice for `ends`, oldest first: as the Claude Code engine words its own (src/engines/claude/notices.js). */
function noticeText(ends) {
  const list = ends.slice().sort((a, b) => a.goneAt - b.goneAt).slice(0, MAX_TOLD);
  const one = list.length === 1;
  const lines = list.map((e) => {
    const parts = [`pid ${e.pid}`];
    if (e.startedAt > 0) parts.push(`started ${when(e.startedAt)}`, `ran for about ${span(e.goneAt - e.startedAt)}`);
    parts.push(`found gone ${when(e.goneAt)}`);
    const cmd = String(e.command || '(command line not read)');
    return `- \`${cmd.length > NOTICE_COMMAND ? `${cmd.slice(0, NOTICE_COMMAND - 3)}...` : cmd}\` (${parts.join(', ')})`;
  });
  const more = ends.length > list.length ? `\n- and ${ends.length - list.length} more` : '';
  return withEnd(`${NOTICE_HEAD} ${one ? 'A command' : 'Commands'} this conversation left running detached ${one ? 'is' : 'are'} no longer running. `
    + `${one ? 'Its exit code' : 'Their exit codes'} cannot be known; look at ${one ? 'its' : 'their'} output if you need the result.\n${lines.join('\n')}${more}`);
}

const keyOf = (d) => `${Number(d.pid) || 0}:${Number(d.startedAt) || 0}`;

/*
 * `turns` is the window's idle-turns.js, `enabled()` whether the notices are on, `proc` the /proc folder and `ticks`
 * its clock ticks per second. `now`, `timers`, `quietMs` and `maxMs` (BATCH_QUIET_MS and BATCH_MAX_MS) are for the
 * checks.
 */
function createDetachedEnds({ turns, enabled = () => true, proc = '/proc', ticks = 100, now = Date.now, timers = {}, log = () => {},
  quietMs = BATCH_QUIET_MS, maxMs = BATCH_MAX_MS } = {}) {
  const quiet = Number.isFinite(quietMs) && quietMs >= 0 ? quietMs : BATCH_QUIET_MS;
  const most = Number.isFinite(maxMs) && maxMs >= 0 ? maxMs : BATCH_MAX_MS;
  const setTimer = timers.setTimeout || setTimeout;
  const clearTimer = timers.clearTimeout || clearTimeout;
  const on = () => { try { return enabled() !== false; } catch (_) { return false; } };
  const followed = new Map();
  let disposed = false;

  function follow(gate) {
    if (disposed || followed.has(gate.id)) return;
    const f = { gate, id: gate.id, seen: null, live: [], ends: [], timer: null, cancel: null };
    followed.set(gate.id, f);
    const off = gate.conv.on((ev) => {
      if (ev && ev.type === 'toolCall') { const c = shellCalls([ev]); if (c.length) { f.live.push(...c); if (f.live.length > 500) f.live.splice(0, f.live.length - 500); } }
    });
    gate.onClose(() => {
      if (f.timer) clearTimer(f.timer);
      if (f.cancel) f.cancel();
      if (f.ends.length) log(`${f.ends.length} detached command(s) of ${f.id} that ended are not told: its page closed first`);
      if (typeof off === 'function') off();
      if (followed.get(f.id) === f) followed.delete(f.id);
    });
  }
  const sub = turns && typeof turns.onOpen === 'function' ? turns.onOpen(follow) : null;

  const calls = (f) => [...shellCalls(f.gate.conv.saved && f.gate.conv.saved.events), ...f.live];

  function schedule(f) {
    if (f.timer) { clearTimer(f.timer); f.timer = null; }
    if (!f.ends.length || f.gate.closed) return;
    const newest = Math.max(...f.ends.map((e) => e.goneAt)), oldest = Math.min(...f.ends.map((e) => e.goneAt));
    const due = Math.min(newest + quiet, oldest + most);
    f.timer = setTimer(() => {
      f.timer = null;
      if (!f.cancel) f.cancel = f.gate.whenReady(() => { f.cancel = null; tell(f); });
    }, Math.max(0, due - now()));
    if (f.timer && typeof f.timer.unref === 'function') f.timer.unref();
  }

  function tell(f) {
    if (!f.ends.length || f.gate.closed) return;
    if (!on()) { f.ends = []; return; }
    const batch = f.ends.splice(0);
    f.gate.send(noticeText(batch), { notice: true }).then((end) => {
      if (!end) log(`the notice of ${batch.length} detached command(s) of ${f.id} that ended was not sent`);
    });
  }

  return {
    /* The detached commands the window's scan just listed for conversation `id`, as [{ pid, command, startedAt }]. */
    saw(id, list) {
      const f = followed.get(String(id || ''));
      if (disposed || !f || f.gate.closed) return [];
      const now_ = now();
      const current = new Map((Array.isArray(list) ? list : []).filter((d) => d && Number(d.pid) > 0).map((d) => [keyOf(d), d]));
      const before = f.seen;
      f.seen = current;
      if (!before || !on()) { if (!on()) f.ends = []; return []; }
      const ended = [];
      for (const [key, d] of before) {
        if (current.has(key)) continue;
        if (!goneFrom(proc, Number(d.pid), Number(d.startedAt) || 0, ticks)) { f.seen.set(key, d); continue; }
        if (!namedBy(d, calls(f))) { log(`detached command ${d.pid} of ${f.id} ended; not told, since none of its shell calls named it`); continue; }
        ended.push({ pid: Number(d.pid), command: String(d.command || ''), startedAt: Number(d.startedAt) || 0, goneAt: now_ });
      }
      if (ended.length) { f.ends.push(...ended); schedule(f); }
      return ended;
    },
    /* What waits to be told for conversation `id`, for the checks. */
    waiting: (id) => { const f = followed.get(String(id || '')); return f ? f.ends.slice() : []; },
    dispose() {
      disposed = true;
      if (sub) sub.dispose();
      for (const f of followed.values()) { if (f.timer) clearTimer(f.timer); if (f.cancel) f.cancel(); }
      followed.clear();
    },
  };
}

module.exports = { createDetachedEnds, noticeText, namesOf, namedBy, shellCalls, goneFrom, BATCH_QUIET_MS, BATCH_MAX_MS, RAN_BEFORE_MS, RAN_SLACK_MS };
