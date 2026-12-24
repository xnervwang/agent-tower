// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tells an OpenCode conversation, with a turn of its own, that a command it left running detached is no longer
 * running: one started with `nohup … &` or `setsid …` that left OpenCode's process tree and still carried the
 * conversation's OPENCODE_SESSION_ID (detached.js). OpenCode wakes a conversation when a command it moved to the
 * background ends, but not for these. Only on Linux, where detached.js can list them.
 *
 * It reads no /proc of its own. saw(id, list) takes each list of the conversation's detached commands that the window
 * already reads for its agent map (chat/index.js detachedOf(), read when a turn starts or ends, when the map opens, and
 * every detached.js RECHECK_MS while the conversation has any), and a command from an earlier list counts as gone once
 * a later one lacks it and /proc/<pid>/stat says so too: no such process, a zombie, or a process that started at
 * another time, which the system gave the same pid to. A list that missed a command for another reason (a reading that
 * failed) finds it still there and is no news.
 *
 * Only a command that ends while a chat page of this window shows the conversation is reported here: the first list
 * after its gate opens (idle-turns.js) only says what runs, so that opening a conversation never starts a turn. What
 * ends while no page shows it is told by the conversation host when the conversation runs there with no window
 * attached (src/agent-host/opencode-ends.js, which runs this same follower over its own gates and readings), and by
 * no one when it does not run at all. Each place says which ends are its own to tell (`owns`): a window those it finds
 * while its page shows the conversation, the host those it finds while no window is attached to it. An end is then
 * claimed (`claim`, claimer() below: a file of its own in a folder of the machine both places share, made only when
 * there is none), so that an end both places find, as while a window reconnects to the host, is told once. A window
 * whose page closes, or that goes, while the notice of ends it claimed still waits gives those claims back (`release`),
 * and the host keeps the ends it found while a window was attached: once no window is attached, it tells those whose
 * claim it can take, those no window took or one gave back, so that an end neither told is not lost, as when the page
 * closed in the notice's batch or the window that was attached had no page of the conversation. A command
 * is the conversation's only when one of its own shell calls (`bash` or
 * `shell` toolCall events, in the history its page opened with and since) named the command's program, from
 * RAN_BEFORE_MS before the command started up to RAN_SLACK_MS after; never when a word after the program starts with
 * `__`. Tools and builds start helpers of their own that carry the conversation's id though no call asked for them, and
 * the Claude Code and Codex engines leave those out the same way (src/engines/claude/left-running.js namedBy,
 * src/engines/codex/detached-owner.js).
 *
 * Commands that end close together are reported in one notice: it waits until BATCH_QUIET_MS have passed since the
 * latest, or BATCH_MAX_MS since the first, and then for the conversation's gate, idle and settled. The notice begins
 * with tower-turns.js NOTICE_HEAD and ends with Agent Tower's end line (chat/src/notices.js withEnd); the mapper marks
 * it synthetic, and the chat page draws it folded as Agent Tower's. A command this extension did not start has no exit
 * code it can know. No notice is sent or kept while enabled() is false: the token mode, or
 * agentTower.chat.opencode.detachedEndNotices in Custom. A notice still waiting when the page closes is given back as
 * above where the ends are claimed, and dropped where they are not: a window whose conversations run in it closes the
 * conversation with its last page, and nothing of it runs to be told.
 */
const fs = require('fs');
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
/* The folder of the claims, under the conversation host's run/<machine>/ (src/agent-host/dirs.js), and how long one is
   kept. */
const TOLD_DIR = 'opencode-told-ends';
const TOLD_KEEP_MS = 7 * 24 * 3600e3;
/* How long, and how many per conversation, the ends a place left to another one are kept to be told by it after all:
   well within TOLD_KEEP_MS, so that it never takes an end whose claim was removed for its age. */
const LEFT_KEEP_MS = 24 * 3600e3;
const MAX_LEFT = 100;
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

/* Whether one of `calls`, made close enough before `entry` ({ command, startedAt }) started, named the program it
   runs. A bare launcher counts as named. */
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
const safe = (k) => String(k).replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 200);

/*
 * claim(id, end) for createDetachedEnds: takes the end `end` ({ pid, startedAt }) of conversation `id` for this place
 * with a file of its own in `dir`, made only when there is none: false once another place, or this one, took it. A
 * folder that cannot be made or written leaves the end to this place. Claims older than TOLD_KEEP_MS are removed as the
 * first claim is made. claim.release(id, end) removes the claim of an end this place took and did not tell, so that
 * another place can take it: true once no claim of it is left.
 */
function claimer(dir, { now = Date.now, keepMs = TOLD_KEEP_MS } = {}) {
  let pruned = false;
  const fileOf = (id, end) => path.join(dir, `${safe(id)}.${Number(end && end.pid) || 0}-${Number(end && end.startedAt) || 0}`);
  const claim = (id, end) => {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { return true; }
    if (!pruned) {
      pruned = true;
      try {
        for (const n of fs.readdirSync(dir)) {
          const f = path.join(dir, n);
          try { if (now() - fs.statSync(f).mtimeMs > keepMs) fs.unlinkSync(f); } catch (_) { /* gone */ }
        }
      } catch (_) { /* not read */ }
    }
    try { fs.writeFileSync(fileOf(id, end), '', { flag: 'wx' }); return true; } catch (e) { return !(e && e.code === 'EEXIST'); }
  };
  claim.release = (id, end) => { try { fs.unlinkSync(fileOf(id, end)); return true; } catch (e) { return !!(e && e.code === 'ENOENT'); } };
  return claim;
}

/*
 * `turns` is the place's idle-turns.js, `enabled()` whether the notices are on, `proc` the /proc folder and `ticks`
 * its clock ticks per second. owns(id) says whether an end of conversation `id` found now is this place's to tell, and
 * claim(id, end) takes it (claimer()); both are asked only of an end that would be told. An end found while owns() is
 * false is kept for up to LEFT_KEEP_MS (`left`), and told here after all once owns() is true and its claim can be
 * taken: no place took it, or the one that did gave it back (release(id, end), claimer()'s by default) without telling
 * it, as a window does whose page closes while the notice waits in its batch, or whose window goes. Each reading
 * (saw()) and each recheck(id) looks at these again. `now`, `timers`, `quietMs` and `maxMs` (BATCH_QUIET_MS and
 * BATCH_MAX_MS) are for the checks.
 */
function createDetachedEnds({ turns, enabled = () => true, proc = '/proc', ticks = 100, now = Date.now, timers = {}, log = () => {},
  quietMs = BATCH_QUIET_MS, maxMs = BATCH_MAX_MS, owns = () => true, claim = () => true, release = claim && claim.release } = {}) {
  const quiet = Number.isFinite(quietMs) && quietMs >= 0 ? quietMs : BATCH_QUIET_MS;
  const most = Number.isFinite(maxMs) && maxMs >= 0 ? maxMs : BATCH_MAX_MS;
  const setTimer = timers.setTimeout || setTimeout;
  const clearTimer = timers.clearTimeout || clearTimeout;
  const on = () => { try { return enabled() !== false; } catch (_) { return false; } };
  const ours = (id) => { try { return owns(id) !== false; } catch (_) { return false; } };
  const take = (id, e) => { try { return claim(id, e) !== false; } catch (_) { return true; } };
  const giveBack = (id, e) => { try { return release(id, e) !== false; } catch (_) { return false; } };
  const followed = new Map();
  let disposed = false;

  /* The ends of `f` that wait to be told, given back for another place to tell: this one no longer will. */
  function letGo(f, why) {
    if (!f.ends.length) return;
    const ends = f.ends.splice(0);
    if (typeof release !== 'function') { log(`${ends.length} detached command(s) of ${f.id} that ended are not told: ${why}`); return; }
    const back = ends.filter((e) => giveBack(f.id, e)).length;
    log(`${back} of ${ends.length} detached command(s) of ${f.id} that ended are given back for another place to tell: ${why}`);
  }

  function follow(gate) {
    if (disposed || followed.has(gate.id)) return;
    const f = { gate, id: gate.id, seen: null, live: [], ends: [], left: [], timer: null, cancel: null };
    followed.set(gate.id, f);
    const off = gate.conv.on((ev) => {
      if (ev && ev.type === 'toolCall') { const c = shellCalls([ev]); if (c.length) { f.live.push(...c); if (f.live.length > 500) f.live.splice(0, f.live.length - 500); } }
    });
    gate.onClose(() => {
      if (f.timer) clearTimer(f.timer);
      if (f.cancel) f.cancel();
      letGo(f, 'its page closed first');
      if (typeof off === 'function') off();
      if (followed.get(f.id) === f) followed.delete(f.id);
    });
  }

  /* The ends `f` left to another place that are this place's to tell now: no longer kept, and claimed here. */
  function takeLeft(f, at) {
    f.left = f.left.filter((e) => at - e.goneAt <= LEFT_KEEP_MS);
    if (!f.left.length || !ours(f.id)) return [];
    const taken = [];
    f.left = f.left.filter((e) => { if (!take(f.id, e)) return true; taken.push(e); return false; });
    if (taken.length) log(`${taken.length} detached command(s) of ${f.id} that ended while another place told its ends are told here: none told them`);
    return taken;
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
      if (!on()) { f.ends = []; f.left = []; return []; }
      const ended = takeLeft(f, now_);
      for (const [key, d] of before || []) {
        if (current.has(key)) continue;
        if (!goneFrom(proc, Number(d.pid), Number(d.startedAt) || 0, ticks)) { f.seen.set(key, d); continue; }
        if (!namedBy(d, calls(f))) { log(`detached command ${d.pid} of ${f.id} ended; not told, since none of its shell calls named it`); continue; }
        const end = { pid: Number(d.pid), command: String(d.command || ''), startedAt: Number(d.startedAt) || 0, goneAt: now_ };
        if (!ours(f.id)) {
          f.left.push(end);
          if (f.left.length > MAX_LEFT) f.left.splice(0, f.left.length - MAX_LEFT);
          log(`detached command ${d.pid} of ${f.id} ended; not told here, since another place tells it`);
          continue;
        }
        if (!take(f.id, d)) { log(`detached command ${d.pid} of ${f.id} ended; not told here, since another place told it`); continue; }
        ended.push(end);
      }
      if (ended.length) { f.ends.push(...ended); schedule(f); }
      return ended;
    },
    /* Conversation `id`'s ends left to another place that are this place's to tell now (takeLeft()), for when the
       place that tells them may have changed with no reading, as when the last window lets go of the conversation. */
    recheck(id) {
      const f = followed.get(String(id || ''));
      if (disposed || !f || f.gate.closed || !on()) return [];
      const ended = takeLeft(f, now());
      if (ended.length) { f.ends.push(...ended); schedule(f); }
      return ended;
    },
    /* The notices waiting for conversation `id`, for the tests. */
    waiting: (id) => { const f = followed.get(String(id || '')); return f ? f.ends.slice() : []; },
    dispose() {
      disposed = true;
      if (sub) sub.dispose();
      for (const f of followed.values()) { if (f.timer) clearTimer(f.timer); if (f.cancel) f.cancel(); letGo(f, 'this place stopped first'); }
      followed.clear();
    },
  };
}

module.exports = { createDetachedEnds, claimer, noticeText, namesOf, namedBy, shellCalls, goneFrom, BATCH_QUIET_MS, BATCH_MAX_MS, RAN_BEFORE_MS, RAN_SLACK_MS, TOLD_DIR,
  TOLD_KEEP_MS, LEFT_KEEP_MS };
